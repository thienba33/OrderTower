<!-- SPDX-License-Identifier: Apache-2.0 -->
# libs/oms — Tier 3 boundary

Barrel công khai cho OMS: orders, inventory, shipments, drivers, returns,
tickets, catalog, BI, assistant, telemetry...

- OMS được import core như shared kernel trong giai đoạn chuyển tiếp.
- Core tuyệt đối không import `libs/oms` hoặc module OMS.
- Khi tách deployable hoàn toàn, OMS chỉ gọi core qua `CoreClient`/outbox.
