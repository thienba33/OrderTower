<!-- SPDX-License-Identifier: Apache-2.0 -->
# Coraza WAF

`waf` là Caddy + Coraza + OWASP CRS, đặt giữa APISIX và hai API:

```text
client -> APISIX :9080 (OIDC, rate limit) -> waf:8080 (Coraza)
  ├── /api/health, /api/audit*, /api/approvals*, /api/workflow*, /api/files*,
  │   /api/notifications*, /api/metrics*, /api/outbox* -> core-api:3001
  └── các route còn lại (OMS, public tracking, telemetry...) -> oms-api:3002
```

APISIX 3.19 không có plugin Coraza; service này là reverse proxy WAF độc lập.
`/healthz` trả 200, các request bị CRS chặn trả 403 kèm thông báo rule.

## Build/run

```bash
docker compose up -d --build waf apisix core-api oms-api
```

Lần đầu build Caddy + CRS có thể mất vài phút vì tải Go module.

## Test

Request hợp lệ qua APISIX vẫn 200. Payload SQLi/XSS mẫu bị 403:

```bash
curl -i "http://localhost:9080/api/public/tracking?orderId=DH-1001%27%20OR%201=1--"
```

WAF log JSON ra stdout của container `waf`; rule vi phạm nằm trong
`http.error.message`. Chỉnh rule/tuning trong `Caddyfile` (`SecRuleEngine`,
`SecRuleUpdateTargetById`, ...) khi có false positive.

## Phạm vi

WAF bảo vệ cả core-api và oms-api, gồm public tracking. Route `/api/health`
đi qua WAF rồi core-api; healthcheck container dùng trực tiếp cổng nội bộ.
Keycloak/login không đi qua WAF; APISIX vẫn bảo vệ bằng rate limit và OIDC.
