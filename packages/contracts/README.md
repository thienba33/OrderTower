<!-- SPDX-License-Identifier: Apache-2.0 -->
# @ordertower/contracts

Contract công khai giữa Tier 1 (core), Tier 3 (OMS), workspace và các tích hợp
ngoài. Package chỉ chứa dữ liệu versioned, không có dependency runtime.

## Nội dung

- `openapi/core.openapi.json` — snapshot OpenAPI Tier 1, sinh từ
  `buildCorePlatformOpenApi()`.
- `openapi/oms.openapi.json` — snapshot OpenAPI Tier 3, sinh từ
  `buildOmsOpenApi()`.
- `schemas/*.schema.json` — JSON Schema draft 2020-12 cho event/audit/workflow/
  file metadata.

## Kiểm tra và cập nhật snapshot

Test `services/api/src/openapi/contracts.spec.ts` so spec hiện tại với snapshot;
CI fail nếu contract đổi mà không cập nhật.

```bash
cd services/api
# kiểm tra
npm test -- --runInBand src/openapi/contracts.spec.ts
# cập nhật snapshot sau khi thay đổi API có chủ đích
UPDATE_CONTRACTS=1 npm test -- --runInBand src/openapi/contracts.spec.ts
# Windows PowerShell: $env:UPDATE_CONTRACTS='1'; npm test -- --runInBand src/openapi/contracts.spec.ts
```

Quy ước version: thay đổi breaking phải tăng `info.version` của spec và ghi
CHANGELOG; snapshot chỉ được cập nhật cùng commit thay đổi API.
