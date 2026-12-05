// SPDX-License-Identifier: Apache-2.0
// Backfill tọa độ cho đơn cũ đã tách địa chỉ mà chưa có tọa độ
// (address_latitude/address_longitude null sau migration 034).
// Chạy 1 lần sau khi deploy, không chạy trong migration vì migration
// không được gọi mạng.
//
//   DATABASE_URL=postgres://... node scripts/backfill-coordinates.mjs [--dry-run] [--limit N]
//
//   --dry-run  chỉ liệt kê đơn cần geocode + chuỗi truy vấn sẽ gửi,
//              không gọi Nominatim, không ghi DB.
//   --limit N  chỉ xử lý tối đa N đơn (mặc định tất cả).
//
// Quy tắc geocode giống hệt GeocodeService
// (services/api/src/address/geocode.service.ts, nguồn chính):
// Nominatim, tối đa 1 request/giây (ở đây chờ 1100ms cho chắc),
// User-Agent ghi rõ tên ứng dụng OrderTower, thử chuỗi đầy đủ trước
// rồi thử tâm phường khi số nhà không khớp, chỉ nhận kết quả trong
// khung Việt Nam và display_name ghi Việt Nam. Không bịa tọa độ: đơn
// nào không lấy được thì ghi log FAIL và để null, chạy lại script sau
// (đơn đã có tọa độ thì lần sau không xử lý nữa).
// Biến môi trường tùy chọn: NOMINATIM_BASE_URL, GEOCODE_USER_AGENT.
// Không cần key/token nào.

import { Pool } from 'pg';

const DEFAULT_BASE_URL = 'https://nominatim.openstreetmap.org';
const DEFAULT_USER_AGENT =
  'OrderTower/1.0.0 (https://github.com/thienba33/OrderTower)';
const MIN_INTERVAL_MS = 1100;
const TIMEOUT_MS = 10_000;

const VIETNAM_BOUNDS = { minLat: 8.0, maxLat: 24.0, minLon: 102.0, maxLon: 110.0 };

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildQueries(address) {
  const trim = (value) => (typeof value === 'string' ? value.trim() : '');
  const street = trim(address.street);
  const ward = trim(address.ward);
  const province = trim(address.province);
  const full = [street, ward, province, 'Việt Nam']
    .filter((part) => part !== '')
    .join(', ');
  const queries = [];
  if (full !== '' && full !== 'Việt Nam') queries.push(full);
  const wardOnly = [ward, province, 'Việt Nam']
    .filter((part) => part !== '')
    .join(', ');
  if (ward !== '' && wardOnly !== full) queries.push(wardOnly);
  return queries;
}

function parseResult(body) {
  if (!Array.isArray(body)) return null;
  for (const item of body) {
    if (typeof item !== 'object' || item === null) continue;
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < VIETNAM_BOUNDS.minLat ||
      lat > VIETNAM_BOUNDS.maxLat ||
      lon < VIETNAM_BOUNDS.minLon ||
      lon > VIETNAM_BOUNDS.maxLon
    ) {
      continue;
    }
    if (typeof item.display_name !== 'string' || !item.display_name.includes('Việt Nam')) {
      continue;
    }
    return { latitude: lat, longitude: lon };
  }
  return null;
}

async function geocodeOne(address, { baseUrl, userAgent, fetchFn, sleepFn }) {
  const queries = buildQueries(address);
  if (queries.length === 0) return { ok: false, reason: 'thiếu tỉnh/phường/đường' };
  for (const query of queries) {
    await sleepFn(MIN_INTERVAL_MS);
    let response;
    try {
      response = await fetchFn(
        `${baseUrl}/search?format=json&limit=3&q=${encodeURIComponent(query)}`,
        {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch (error) {
      return { ok: false, reason: `lỗi mạng: ${error.message}` };
    }
    if (!response.ok) {
      return { ok: false, reason: `Nominatim trả ${response.status}` };
    }
    const found = parseResult(await response.json());
    if (found) return { ok: true, coords: found };
  }
  return { ok: false, reason: 'Nominatim không trả kết quả' };
}

function parseArgs(argv) {
  const opts = { dryRun: false, limit: null };
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (!Number.isInteger(n) || n <= 0) throw new Error('--limit phải là số nguyên dương.');
      opts.limit = n;
    } else {
      throw new Error(`Tham số không biết: ${arg}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('Thiếu biến môi trường DATABASE_URL.');
  }
  const baseUrl = process.env.NOMINATIM_BASE_URL ?? DEFAULT_BASE_URL;
  const userAgent = process.env.GEOCODE_USER_AGENT ?? DEFAULT_USER_AGENT;
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const found = await pool.query(
      `SELECT id, address FROM orders
        WHERE address_latitude IS NULL
          AND address IS NOT NULL
        ORDER BY id
        ${opts.limit !== null ? 'LIMIT $1' : ''}`,
      opts.limit !== null ? [opts.limit] : [],
    );
    let ok = 0;
    let failed = 0;
    let skipped = 0;
    for (const row of found.rows) {
      const address = typeof row.address === 'string' ? JSON.parse(row.address) : row.address;
      const queries = buildQueries(address ?? {});
      if (queries.length === 0) {
        skipped += 1;
        console.log(`SKIP ${row.id}: chưa tách đủ tỉnh/phường/đường, không geocode.`);
        continue;
      }
      if (opts.dryRun) {
        console.log(`WOULD-GEOCODE ${row.id}: "${queries[0]}"${queries[1] ? ` (dự phòng: "${queries[1]}")` : ''}`);
        continue;
      }
      const result = await geocodeOne(address, {
        baseUrl,
        userAgent,
        fetchFn: globalThis.fetch,
        sleepFn: sleep,
      });
      if (!result.ok) {
        failed += 1;
        console.log(`FAIL ${row.id}: ${result.reason}.`);
        continue;
      }
      await pool.query(
        'UPDATE orders SET address_latitude = $1, address_longitude = $2 WHERE id = $3',
        [result.coords.latitude, result.coords.longitude, row.id],
      );
      ok += 1;
      console.log(`OK ${row.id}: ${result.coords.latitude},${result.coords.longitude}`);
    }
    console.log(
      `Xong: ${found.rows.length} đơn xét, ${ok} có tọa độ, ${failed} lỗi, ${skipped} bỏ qua${opts.dryRun ? ' (dry-run, chưa ghi gì)' : ''}.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Backfill tọa độ lỗi: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
