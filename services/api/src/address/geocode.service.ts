// SPDX-License-Identifier: Apache-2.0
import { Injectable, Logger } from '@nestjs/common';

// Geocode 1 lần bằng Nominatim (dịch vụ tìm kiếm của OpenStreetMap),
// rồi lưu tọa độ vào DB; màn tài xế chỉ đọc tọa độ đã lưu, không gọi
// lại mỗi lần mở màn. Tuân thủ chính sách sử dụng Nominatim
// (https://operations.osmfoundation.org/policies/nominatim/):
//   - tối đa 1 request/giây (hàng đợi nối tiếp + chờ đủ 1000ms giữa
//     2 lần gọi), không geocode hàng loạt vượt giới hạn;
//   - gửi User-Agent ghi rõ tên ứng dụng OrderTower;
//   - chỉ hiển thị kết quả cho nhu cầu demo (vài chục điểm), không tải
//     hay cache tile/bản đồ ở đây.
// Không dùng nhà cung cấp nào đòi key thương mại, không commit key/token
// nào: chỉ có 2 biến môi trường tùy chọn NOMINATIM_BASE_URL và
// GEOCODE_USER_AGENT, và GEOCODE_ENABLED=false để tắt hẳn (khi đó mọi
// lần gọi trả null, địa chỉ vẫn lưu bình thường, chỉ không có tọa độ).
// Không bao giờ bịa tọa độ: địa chỉ không tra được (hết kết quả, ngoài
// Việt Nam, lỗi mạng, bị chặn) thì trả null và ghi log, đơn đó lên màn
// tài xế ở danh sách "chưa có tọa độ" kèm link mở OpenStreetMap ngoài,
// không chấm sai vị trí trên bản đồ.
export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface GeocodeInput {
  province?: string;
  ward?: string;
  street?: string;
}

export const DEFAULT_NOMINATIM_BASE_URL =
  'https://nominatim.openstreetmap.org';
// User-Agent mặc định: tên ứng dụng + repo công khai để Nominatim liên
// hệ khi cần, theo đúng chính sách (không dùng địa chỉ .invalid hay
// email giả: lần thử với contact demo@example.invalid đã bị Nominatim
// trả "Access denied", đổi sang User-Agent này thì gọi được ngay).
export const DEFAULT_GEOCODE_USER_AGENT =
  'OrderTower/1.0.0 (https://github.com/thienba33/OrderTower)';

// Khoảng chờ tối thiểu giữa 2 request Nominatim (chính sách: tối đa
// 1 request/giây).
export const NOMINATIM_MIN_INTERVAL_MS = 1000;

const NOMINATIM_TIMEOUT_MS = 10_000;

// Khung bao Việt Nam (nới nhẹ quanh biên thật 8,6-23,4 vĩ độ,
// 102,1-109,5 kinh độ): kết quả ngoài khung này chắc chắn sai nước,
// không lưu.
const VIETNAM_BOUNDS = {
  minLat: 8.0,
  maxLat: 24.0,
  minLon: 102.0,
  maxLon: 110.0,
};

export function isWithinVietnam(
  latitude: number,
  longitude: number,
): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= VIETNAM_BOUNDS.minLat &&
    latitude <= VIETNAM_BOUNDS.maxLat &&
    longitude >= VIETNAM_BOUNDS.minLon &&
    longitude <= VIETNAM_BOUNDS.maxLon
  );
}

// Chuỗi truy vấn Nominatim cho 1 địa chỉ, theo thứ tự thử:
// (1) đủ phần (đường, phường, tỉnh) để lấy điểm chính xác tới số nhà
// khi OSM có dữ liệu; (2) chỉ phường + tỉnh để lấy tâm phường khi số
// nhà không khớp (ví dụ số nhà ghi phường cũ đã sáp nhập, hoặc đường
// chưa có trên OSM). Tâm phường vẫn là kết quả thật do Nominatim trả
// về cho phường đó, không phải tọa độ bịa. Không có phường thì chỉ
// thử chuỗi đủ phần.
export function buildGeocodeQueries(input: GeocodeInput): string[] {
  const trim = (value: string | undefined): string =>
    value === undefined ? '' : value.trim();
  const street = trim(input.street);
  const ward = trim(input.ward);
  const province = trim(input.province);
  const full = [street, ward, province, 'Việt Nam']
    .filter((part) => part !== '')
    .join(', ');
  const queries: string[] = [];
  if (full !== '' && full !== 'Việt Nam') {
    queries.push(full);
  }
  const wardOnly = [ward, province, 'Việt Nam']
    .filter((part) => part !== '')
    .join(', ');
  if (ward !== '' && wardOnly !== full) {
    queries.push(wardOnly);
  }
  return queries;
}

// Đọc kết quả Nominatim (mảng JSON, mỗi phần tử có lat/lon dạng chuỗi
// và display_name): lấy kết quả đầu tiên có tọa độ hợp lệ trong khung
// Việt Nam và display_name ghi Việt Nam. Kết quả ngoài Việt Nam hoặc
// thiếu display_name thì bỏ qua, không lưu sai nước.
export function parseGeocodeResult(body: unknown): Coordinates | null {
  if (!Array.isArray(body)) {
    return null;
  }
  for (const item of body) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const latitude = Number(record.lat);
    const longitude = Number(record.lon);
    if (!isWithinVietnam(latitude, longitude)) {
      continue;
    }
    const displayName =
      typeof record.display_name === 'string' ? record.display_name : '';
    if (!displayName.includes('Việt Nam')) {
      continue;
    }
    return { latitude, longitude };
  }
  return null;
}

export type FetchFn = typeof fetch;
export type SleepFn = (ms: number) => Promise<void>;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class GeocodeService {
  private readonly logger = new Logger(GeocodeService.name);
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly enabled: boolean;
  // Hàm gọi mạng + chờ: mặc định fetch toàn cục và setTimeout thật.
  // Kiểm thử dùng GeocodeService.withTransport để thay bằng hàm giả,
  // không truyền qua constructor vì NestJS sẽ đòi resolve tham số
  // constructor thành provider.
  private fetchFn: FetchFn = globalThis.fetch;
  private sleepFn: SleepFn = defaultSleep;
  // Thời điểm bắt đầu request gần nhất + hàng đợi nối tiếp: mọi lần
  // gọi geocode() đều xếp hàng sau lần trước, và lần gọi sau chờ đủ
  // 1000ms kể từ lần trước, dù gọi từ nhiều chỗ cùng lúc.
  private lastRequestAt = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    this.baseUrl =
      process.env.NOMINATIM_BASE_URL ?? DEFAULT_NOMINATIM_BASE_URL;
    this.userAgent =
      process.env.GEOCODE_USER_AGENT ?? DEFAULT_GEOCODE_USER_AGENT;
    this.enabled = process.env.GEOCODE_ENABLED !== 'false';
  }

  // Dựng service với hàm fetch/chờ giả, chỉ dùng trong kiểm thử.
  static withTransport(fetchFn: FetchFn, sleepFn?: SleepFn): GeocodeService {
    const service = new GeocodeService();
    service.fetchFn = fetchFn;
    if (sleepFn !== undefined) {
      service.sleepFn = sleepFn;
    }
    return service;
  }

  // Geocode 1 địa chỉ (đã tách đủ tỉnh/phường/đường). Không bao giờ
  // ném lỗi: mọi thất bại đều trả null để đường lưu địa chỉ không vỡ
  // chỉ vì Nominatim lỗi.
  async geocode(input: GeocodeInput): Promise<Coordinates | null> {
    const run = this.queue.then(() => this.geocodeOnce(input));
    // Hàng đợi không giữ lỗi: lần gọi sau vẫn chạy dù lần trước lỗi.
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async geocodeOnce(input: GeocodeInput): Promise<Coordinates | null> {
    if (!this.enabled) {
      return null;
    }
    const queries = buildGeocodeQueries(input);
    if (queries.length === 0) {
      return null;
    }
    for (const query of queries) {
      try {
        await this.waitForRateLimit();
        const url = `${this.baseUrl}/search?format=json&limit=3&q=${encodeURIComponent(query)}`;
        const response = await this.fetchFn(url, {
          headers: {
            'User-Agent': this.userAgent,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
        });
        if (!response.ok) {
          // 403/429 là Nominatim chặn/tốc độ: ghi log và dừng, không
          // thử chuỗi còn lại để không chọc thêm vào giới hạn.
          this.logger.warn(
            `Nominatim trả ${response.status} cho "${query}", bỏ geocode địa chỉ này.`,
          );
          return null;
        }
        const body: unknown = await response.json();
        const found = parseGeocodeResult(body);
        if (found) {
          return found;
        }
      } catch (error) {
        this.logger.warn(
          `Geocode lỗi cho "${query}": ${error instanceof Error ? error.message : String(error)}`,
        );
        return null;
      }
    }
    this.logger.warn(
      `Nominatim không trả kết quả cho địa chỉ "${queries[0]}", đơn sẽ không có tọa độ.`,
    );
    return null;
  }

  private async waitForRateLimit(): Promise<void> {
    const now = Date.now();
    const wait = NOMINATIM_MIN_INTERVAL_MS - (now - this.lastRequestAt);
    if (wait > 0) {
      await this.sleepFn(wait);
    }
    this.lastRequestAt = Date.now();
  }
}
