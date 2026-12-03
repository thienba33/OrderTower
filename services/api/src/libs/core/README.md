<!-- SPDX-License-Identifier: Apache-2.0 -->
# libs/core — Tier 1 boundary

Barrel công khai cho core platform: auth, tenant, workflow, approvals, audit,
storage, notification, outbox, observability, admin users.

- Code vẫn nằm trong `src/<module>` để tránh refactor đường dẫn lớn.
- `src/libs/core/index.ts` là entrypoint duy nhất cho app core.
- `dependency-cruiser` chặn mọi import từ core sang module OMS.
