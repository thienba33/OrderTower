// SPDX-License-Identifier: Apache-2.0
import {
  buildGeocodeQueries,
  DEFAULT_GEOCODE_USER_AGENT,
  GeocodeService,
  isWithinVietnam,
  NOMINATIM_MIN_INTERVAL_MS,
  parseGeocodeResult,
} from './geocode.service';

describe('buildGeocodeQueries', () => {
  it('đủ phần thì thử chuỗi đầy đủ trước, tâm phường sau', () => {
    expect(
      buildGeocodeQueries({
        street: 'Số 12 phố Hàng Bè',
        ward: 'Phường Hoàn Kiếm',
        province: 'Hà Nội',
      }),
    ).toEqual([
      'Số 12 phố Hàng Bè, Phường Hoàn Kiếm, Hà Nội, Việt Nam',
      'Phường Hoàn Kiếm, Hà Nội, Việt Nam',
    ]);
  });

  it('không có phường thì chỉ có chuỗi đầy đủ', () => {
    expect(
      buildGeocodeQueries({ street: 'Số 12 phố Hàng Bè', province: 'Hà Nội' }),
    ).toEqual(['Số 12 phố Hàng Bè, Hà Nội, Việt Nam']);
  });

  it('địa chỉ trống thì không có chuỗi truy vấn nào', () => {
    expect(buildGeocodeQueries({})).toEqual([]);
    expect(buildGeocodeQueries({ province: '   ' })).toEqual([]);
  });
});

describe('isWithinVietnam', () => {
  it('Hà Nội trong khung, Bangkok ngoài khung', () => {
    expect(isWithinVietnam(21.0278, 105.8342)).toBe(true);
    expect(isWithinVietnam(13.7563, 100.5018)).toBe(false);
    expect(isWithinVietnam(Number.NaN, 105.8)).toBe(false);
  });
});

describe('parseGeocodeResult', () => {
  it('lấy kết quả đầu tiên hợp lệ trong Việt Nam', () => {
    expect(
      parseGeocodeResult([
        {
          lat: '21.0335401',
          lon: '105.8537374',
          display_name: '12, Phố Hàng Bè, Phường Hoàn Kiếm, Thành phố Hà Nội, Việt Nam',
        },
      ]),
    ).toEqual({ latitude: 21.0335401, longitude: 105.8537374 });
  });

  it('bỏ kết quả ngoài Việt Nam, lấy kết quả sau trong Việt Nam', () => {
    expect(
      parseGeocodeResult([
        { lat: '13.7563', lon: '100.5018', display_name: 'Bangkok, Thailand' },
        {
          lat: '21.0231627',
          lon: '105.8508042',
          display_name: 'Phường Cửa Nam, Thành phố Hà Nội, Việt Nam',
        },
      ]),
    ).toEqual({ latitude: 21.0231627, longitude: 105.8508042 });
  });

  it('không có kết quả hợp lệ thì trả null, không bịa tọa độ', () => {
    expect(parseGeocodeResult([])).toBeNull();
    expect(parseGeocodeResult([{ lat: '48.85', lon: '2.35', display_name: 'Paris, France' }])).toBeNull();
    expect(parseGeocodeResult(null)).toBeNull();
    expect(parseGeocodeResult([{ lat: 'abc', lon: '105.8', display_name: 'Hà Nội, Việt Nam' }])).toBeNull();
  });
});

describe('GeocodeService', () => {
  const wardResult = [
    {
      lat: '21.0231627',
      lon: '105.8508042',
      display_name: 'Phường Cửa Nam, Thành phố Hà Nội, Việt Nam',
    },
  ];

  function jsonResponse(body: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as Response;
  }

  it('gọi Nominatim với User-Agent OrderTower và trả tọa độ', async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchFn = jest.fn(async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      return jsonResponse(wardResult);
    });
    const service = GeocodeService.withTransport(fetchFn as unknown as typeof fetch);
    const found = await service.geocode({
      street: 'Số 5 phố Trần Hưng Đạo',
      ward: 'Phường Cửa Nam',
      province: 'Hà Nội',
    });
    expect(found).toEqual({ latitude: 21.0231627, longitude: 105.8508042 });
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toContain('nominatim.openstreetmap.org/search');
    expect(seen[0].url).toContain(encodeURIComponent('Số 5 phố Trần Hưng Đạo'));
    expect(
      (seen[0].init?.headers as Record<string, string>)['User-Agent'],
    ).toBe(DEFAULT_GEOCODE_USER_AGENT);
  });

  it('chuỗi đầy đủ không có kết quả thì thử tâm phường', async () => {
    const fetchFn: jest.Mock = jest.fn(async () => jsonResponse([]));
    const service = GeocodeService.withTransport(
      fetchFn as unknown as typeof fetch,
      async () => undefined,
    );
    const found = await service.geocode({
      street: 'Số 99 phố Không Có',
      ward: 'Phường Cửa Nam',
      province: 'Hà Nội',
    });
    // Lần 1 trả [], lần 2 cũng [] nên cuối cùng null; nhưng phải gọi 2 lần.
    expect(found).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls[1][0] as unknown as string).toContain(
      encodeURIComponent('Phường Cửa Nam, Hà Nội, Việt Nam'),
    );
  });

  it('chuỗi đầy đủ có kết quả thì không gọi thêm lần tâm phường', async () => {
    const fetchFn = jest.fn(async () => jsonResponse(wardResult));
    const service = GeocodeService.withTransport(
      fetchFn as unknown as typeof fetch,
      async () => undefined,
    );
    await service.geocode({
      street: 'Số 5 phố Trần Hưng Đạo',
      ward: 'Phường Cửa Nam',
      province: 'Hà Nội',
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('Nominatim trả lỗi thì dừng và trả null, không ném', async () => {
    const fetchFn = jest.fn(async () => jsonResponse([], 403));
    const service = GeocodeService.withTransport(fetchFn as unknown as typeof fetch);
    await expect(
      service.geocode({
        street: 'Số 5 phố Trần Hưng Đạo',
        ward: 'Phường Cửa Nam',
        province: 'Hà Nội',
      }),
    ).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('lỗi mạng thì trả null, không ném ra đường lưu địa chỉ', async () => {
    const fetchFn = jest.fn(async () => {
      throw new Error('fetch failed');
    });
    const service = GeocodeService.withTransport(fetchFn as unknown as typeof fetch);
    await expect(
      service.geocode({
        street: 'Số 5 phố Trần Hưng Đạo',
        ward: 'Phường Cửa Nam',
        province: 'Hà Nội',
      }),
    ).resolves.toBeNull();
  });

  it('2 lần gọi liên tiếp cách nhau ít nhất 1 giây theo chính sách Nominatim', async () => {
    const fetchFn = jest.fn(async () => jsonResponse(wardResult));
    const slept: number[] = [];
    const service = GeocodeService.withTransport(
      fetchFn as unknown as typeof fetch,
      async (ms: number) => {
        slept.push(ms);
      },
    );
    await service.geocode({
      street: 'Số 5 phố Trần Hưng Đạo',
      ward: 'Phường Cửa Nam',
      province: 'Hà Nội',
    });
    await service.geocode({
      street: 'Số 20 phố Hoàng Văn Thụ',
      ward: 'Phường Hồng Bàng',
      province: 'Hải Phòng',
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    // Lần 2 phải chờ đủ khoảng 1000ms kể từ lần 1 (trừ thời gian gọi
    // fetch lần 1, vốn ~0ms với fetch giả nên gần như đủ 1000ms).
    expect(slept.length).toBe(1);
    expect(slept[0]).toBeGreaterThanOrEqual(
      NOMINATIM_MIN_INTERVAL_MS - 50,
    );
  });
});
