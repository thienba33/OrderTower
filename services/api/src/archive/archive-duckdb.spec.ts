// SPDX-License-Identifier: Apache-2.0
import { buildDuckDbQuery } from './archive.service';

describe('buildDuckDbQuery', () => {
  it('dựng query read_parquet với limit', () => {
    const sql = buildDuckDbQuery('/tmp/orders.parquet', {
      from: null,
      to: null,
      channelId: null,
      limit: 20,
    });
    expect(sql).toContain("read_parquet('/tmp/orders.parquet')");
    expect(sql).toContain('GROUP BY state');
    expect(sql).toContain('LIMIT 20');
  });

  it('thêm filter ngày/kênh và escape dấu nháy', () => {
    const sql = buildDuckDbQuery("/tmp/o'brien.parquet", {
      from: '2026-01-01',
      to: '2026-01-31',
      channelId: "K-1001' OR 1=1",
      limit: 5,
    });
    expect(sql).toContain("created_at >= '2026-01-01'");
    expect(sql).toContain("created_at <= '2026-01-31 23:59:59'");
    expect(sql).toContain("channel_id = 'K-1001'' OR 1=1'");
    expect(sql).toContain("read_parquet('/tmp/o''brien.parquet')");
  });
});
