// SPDX-License-Identifier: Apache-2.0
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildHttpsOptions } from './tls';

const KEYS = [
  'TLS_CERT_FILE',
  'TLS_KEY_FILE',
  'TLS_CA_FILE',
  'TLS_REQUEST_CERT',
  'TLS_REJECT_UNAUTHORIZED',
] as const;

describe('buildHttpsOptions', () => {
  const saved = Object.fromEntries(
    KEYS.map((key) => [key, process.env[key]]),
  ) as Record<(typeof KEYS)[number], string | undefined>;

  afterEach(() => {
    for (const key of KEYS) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  });

  it('trả undefined khi không cấu hình cert/key', () => {
    delete process.env.TLS_CERT_FILE;
    delete process.env.TLS_KEY_FILE;
    expect(buildHttpsOptions()).toBeUndefined();
  });

  it('đọc cert/key/ca và bật mTLS theo env', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ordertower-tls-'));
    try {
      const cert = join(dir, 'cert.pem');
      const key = join(dir, 'key.pem');
      const ca = join(dir, 'ca.pem');
      writeFileSync(cert, 'cert');
      writeFileSync(key, 'key');
      writeFileSync(ca, 'ca');
      process.env.TLS_CERT_FILE = cert;
      process.env.TLS_KEY_FILE = key;
      process.env.TLS_CA_FILE = ca;
      process.env.TLS_REQUEST_CERT = 'true';

      const options = buildHttpsOptions();
      expect(options?.cert.toString()).toBe('cert');
      expect(options?.key.toString()).toBe('key');
      expect(options?.ca?.toString()).toBe('ca');
      expect(options?.requestCert).toBe(true);
      expect(options?.rejectUnauthorized).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
