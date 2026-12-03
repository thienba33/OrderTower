<!-- SPDX-License-Identifier: Apache-2.0 -->
# OrderTower OMS UI (Tier 3)

App Next.js riêng cho giao diện nghiệp vụ OMS, tách khỏi workspace Tier 2.
Tái dùng page/component `apps/web` trong giai đoạn tách app.

## Chạy local

```bash
cd apps/oms
npm install
npm run dev   # http://localhost:3007
```

Biến môi trường:

- `APP_ORIGIN=http://localhost:3007`
- `KEYCLOAK_CLIENT_ID=ordertower-web` (redirect đã đăng ký thêm 3007)
- `KEYCLOAK_URL=http://localhost:9080`
- `KEYCLOAK_INTERNAL_URL=http://keycloak:8080`
- `API_BASE_URL=http://localhost:9080/api`
- `OMS_ONLY=1`
- `NEXT_PUBLIC_OMS_ONLY=1`

Menu chỉ hiển thị Tier 3 (đơn hàng, kho, phân phối, CSKH, đội xe, hạn chế,
địa chỉ, telesale) và màn di động/tracking; không hiển thị H-P-D-I.
