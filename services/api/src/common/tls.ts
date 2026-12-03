// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';

export interface ApiHttpsOptions {
  cert: Buffer;
  key: Buffer;
  ca?: Buffer;
  requestCert: boolean;
  rejectUnauthorized: boolean;
}

// Cấu hình HTTPS/mTLS cho core-api và oms-api từ biến môi trường.
// Không đặt TLS_CERT_FILE/TLS_KEY_FILE thì API giữ HTTP như môi trường dev.
export function buildHttpsOptions(): ApiHttpsOptions | undefined {
  const certFile = process.env.TLS_CERT_FILE;
  const keyFile = process.env.TLS_KEY_FILE;
  if (!certFile || !keyFile) {
    return undefined;
  }
  const caFile = process.env.TLS_CA_FILE;
  return {
    cert: readFileSync(certFile),
    key: readFileSync(keyFile),
    ...(caFile ? { ca: readFileSync(caFile) } : {}),
    requestCert: process.env.TLS_REQUEST_CERT === 'true',
    rejectUnauthorized: process.env.TLS_REJECT_UNAUTHORIZED !== 'false',
  };
}
