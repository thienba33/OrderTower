<!-- SPDX-License-Identifier: Apache-2.0 -->
# OrderTower Workspace (Tier 2)

App Next.js độc lập cho workspace H-P-D-I, tái dùng page/component của
`apps/web` trong giai đoạn tách app (Next `experimental.externalDir`).

## Chạy local

```bash
cd apps/workspace
npm install
npm run dev   # http://localhost:3006
```

Biến môi trường giống `apps/web`:

- `APP_ORIGIN=http://localhost:3006`
- `KEYCLOAK_CLIENT_ID=ordertower-web` (dùng chung client, redirect URI đã
  đăng ký thêm `http://localhost:3006/auth/callback`)
- `KEYCLOAK_URL=http://localhost:9080`
- `KEYCLOAK_INTERNAL_URL=http://keycloak:8080`
- `API_BASE_URL=http://localhost:9080/api`
- `WORKSPACE_ONLY=1`
- `NEXT_PUBLIC_WORKSPACE_ONLY=1`

Keycloak cần client `ordertower-workspace` với redirect URI
`http://localhost:3006/auth/callback`.

## Phạm vi

- H: My Work, notifications, drive, wiki, calendar.
- P: approvals, BPMN processes, documents (e-Office), forms, Kanban.
- D: analytics/BI/DX-Score, catalog/quality, cold data, map.
- I: assistant, search, agents, OCR.

Các trang đang re-export từ `apps/web/app/workspace/*`; khi ổn định sẽ chuyển
sang package dùng chung để bỏ phụ thuộc chéo app.
