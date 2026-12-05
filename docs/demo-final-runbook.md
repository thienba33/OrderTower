<!-- SPDX-License-Identifier: Apache-2.0 -->
# Runbook demo 15 phút - OLP PMNM 2026

> Kịch bản cho vòng chung kết. Bản này dùng **một web app `:3000`** trên
> nhánh `dev`: Tier 2 H-P-D-I (`/workspace`) và
> Tier 3 OMS (`/orders`, `/warehouse`, ...).
> Mục tiêu: 15 phút, không lỗi, có phương án dự phòng.

## 1. Trước khi demo (checklist)

- [ ] Docker Desktop chạy; `docker compose ps` đủ 14 service mặc định
      (db-migrate exited là bình thường; thêm 4 service khi bật profile
      secrets/observability).
- [ ] Web `:3000/workspace` mở được; sidebar 2 nhóm lớn (Nghiệp vụ,
      Không gian làm việc) mở được; `/orders` mở được trong cùng app.
- [ ] `make smoke` pass.
- [ ] Đã reset dữ liệu seed: `make reset && make up-build` (xóa volume).
- [ ] Keycloak đã import realm; đăng nhập thử `demo.dispatcher`.
- [ ] ClamAV đã tải signature (healthcheck healthy) nếu demo upload.
- [ ] AI provider hoạt động **hoặc** đã thử fallback luật.
- [ ] MFA: `demo.admin`/`demo.manager` yêu cầu TOTP; dùng tài khoản không
      MFA cho luồng chính, hoặc đã cấu hình TOTP trước.
- [ ] Nếu admin/manager đã có OTP credential cũ (không hiện QR), chạy
      `bash scripts/keycloak-mfa-qr-reset.sh` để reset về cấu hình QR.
      Lần đầu: password -> QR -> OTP -> recovery codes; mã dự phòng dùng ở
      "Try another way".
- [ ] Trình duyệt 1440px, tắt extension chặn; tab dự phòng.
- [ ] Slide + video dự phòng + public URL (nếu có).

## 2. Tài khoản demo

| Tài khoản | Vai | Dùng cho |
|---|---|---|
| `demo.dispatcher` | Điều phối viên | Luồng chính: tạo đơn, điều xe |
| `demo.warehouse-staff` | Nhân viên kho | Đóng gói, tồn kho |
| `demo.driver` | Tài xế | Giao hàng, ảnh bằng chứng |
| `demo.customer-service` | CSKH | Ticket, cuộc gọi, hoàn hàng |
| `demo.manager` | Quản lý | Duyệt, BI/DX-Score (MFA) |
| `demo.admin` | Quản trị viên | Audit, workflow (MFA) |
| `demo.customer` | Khách hàng mô phỏng | Tracking |

Mật khẩu: `ORDERTOWER_DEMO_PASSWORD` trong `.env`.

7 tài khoản trên là tài khoản dùng cho demo; đủ 18 tài khoản demo trong realm
(xem `docs/architecture.md` mục 6).

## 3. Kịch bản 15 phút

### 0:00-2:00 - Bài toán, kiến trúc, PoF

**Nói:**
- Bài toán hộ kinh doanh đa kênh: đơn trùng, tồn kho, điều phối, audit.
- DX-OS 3 tầng: Tier 1 headless (Keycloak, APISIX/WAF, Postgres,
  SeaweedFS/ClamAV, workflow, audit); Tier 2 workspace H-P-D-I; Tier 3 OMS.
- PoF: Apache-2.0, REUSE, SBOM, CI, release; **không** dùng Vault/Redpanda
  vì license không OSI.

**Mở:** `http://localhost:3000/workspace` - sidebar 20 mục, 2 nhóm lớn:
`Nghiệp vụ` (Tier 3) và `Không gian làm việc` (Tier 2, Tổng quan + 4 trang
Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI gom trong 2 nhóm con Công
việc, Dữ liệu và trí tuệ). Giải thích đây là Tier 2; Tier 3 bọc nghiệp vụ
OMS, cùng một web app `:3000`.

### 2:00-5:00 - Tier 1: SSO, gateway, audit, storage

1. Đăng nhập `demo.dispatcher` qua Keycloak (PKCE).
2. Mở DevTools -> Network: request đi qua `:9080` (APISIX), không gọi thẳng
   core-api `:3001`/oms-api `:3003`.
3. Mở `/admin` (nếu dùng admin) hoặc gọi `GET /api/audit/verify`: chuỗi hash
   hợp lệ, số bản ghi.
4. Nếu demo upload: mở chi tiết đơn -> upload ảnh bằng chứng; nói ClamAV quét
   `INSTREAM` trước khi lưu SeaweedFS.
5. Nếu có thời gian: thử `curl http://localhost:9080/api/orders` không token
   -> 401; `http://localhost:9080/api/openapi.json` -> 200.

### 5:00-9:00 - Tier 2: Không gian làm việc

1. **Việc của tôi:** `/workspace/my-work` - việc được giao, duyệt, ticket, thông báo.
2. **Phê duyệt:** `/workspace/approvals` - duyệt/từ chối, người xin không tự duyệt.
3. **Phân tích:** `/workspace/analytics` - dự báo, bất thường, đề xuất, DX-Score;
   mở panel "Phả hệ dữ liệu".
4. **Trợ lý AI:** mở widget Trợ lý AI (góc phải) hoặc `/workspace/assistant` - hỏi:
   - "Có đơn nào quá hạn không?"
   - "Tồn kho nào sắp hết?"
   - "Đơn DH-1001 đang ở trạng thái nào?"
   Chỉ ra citation, tool đã dùng, badge AI/Luật.
5. **IT/OT:** `/fleet-twin` - 5 xe, trạng thái twin; bấm mô phỏng telemetry
   (nếu có quyền) để thấy online/stale/offline.

### 9:00-13:00 - Tier 3: OMS end-to-end

1. `/orders` - tạo đơn mới với địa chỉ thiếu phường/xã -> độ tin cậy thấp.
2. Gửi lại cùng idempotency key -> chặn trùng.
3. Chuyển trạng thái: Mới tạo -> Đã kiểm tra -> Chờ kho; thử vượt tồn kho ->
   bị chặn.
4. `/warehouse` - tồn khả dụng đã trừ giữ chỗ; đóng gói.
5. `/distribution` - chia đơn; `/orders/[id]` - tạo shipment, điều xe.
6. `/driver` - đăng nhập `demo.driver`, chỉ thấy chuyến của mình; giao hàng
   kèm ảnh.
7. `/tracking` - tra cứu công khai bằng mã đơn + SĐT; chỉ thấy trạng thái,
   không thấy PII nội bộ.
8. `/admin` - audit các bước vừa làm; verify chuỗi hash.

### 13:00-15:00 - Bốn nguyên lý, giới hạn, roadmap

- (i) Archive Parquet + cold data; (ii) telemetry/twin; (iii) lineage;
  (iv) WAF/ClamAV/RLS/GitOps/backup.
- Nói rõ giới hạn: lakehouse là Parquet + DuckDB (chưa Iceberg/Trino);
  twin mô phỏng HTTP + MQTT (chưa Orion); lineage trong phạm vi DX-Score;
  GitOps mới cho app/observability; AI tool-calling + fallback luật (chưa
  vector RAG).
- Roadmap: audit OMS đã qua outbox + HTTP ingest, notifications + approvals + storage + workflow instance/audit read/version đã qua CoreClient; OMS không đọc/ghi bảng core; core đọc OMS qua OmsClient; database vật lý đã tách `ordertower_core`/`ordertower_oms`; compensation bền vững trong `oms.workflow_compensations`; còn tách app workspace, vector RAG, DR tự động.

## 4. Phương án dự phòng

| Sự cố | Xử lý |
|---|---|
| Keycloak chậm/không login | Đợi 60-90s; thử tab ẩn danh; dùng video dự phòng |
| AI hết quota/lỗi | Chuyển sang fallback luật; nói rõ "chế độ luật" |
| ClamAV chưa sẵn sàng | Bỏ phần upload; demo file đã có |
| Web trắng/500 | `docker compose logs web`; restart web; dùng video |
| API 401 | Đăng xuất/đăng nhập lại; kiểm tra token hết hạn |
| Seed trống/sai | `make reset && make up-build` trước demo; không làm giữa demo |
| MFA không có TOTP | Dùng tài khoản không MFA cho luồng chính; admin chỉ demo nếu đã setup |

## 5. Câu hỏi thường gặp của giám khảo

| Câu hỏi | Trả lời ngắn |
|---|---|
| Tier 1 có UI không? | Không; chỉ API/OpenAPI. Keycloak admin là UI của thành phần ngoài. |
| Workflow có phải BPMN? | Hiện là state machine JSON có version, kèm BPMN 2.0 export/import và runtime `bpmn-engine` chạy song song. |
| Lakehouse có phải Iceberg? | Không; hiện là Parquet/S3 + manifest + cold query. |
| Twin có phải Orion? | Không; hiện là telemetry HTTP + MQTT + PostGIS, NGSI-LD tối giản; chưa Orion. |
| AI có RAG vector? | Chưa; hiện tool-calling + truy vấn từ khóa + citation + fallback luật. |
| PoF license? | Apache-2.0, REUSE, SBOM; `LICENSES.md` và `THIRD_PARTY_NOTICES.md` đã có. |
| Khác gì OMS thường? | Tách Tier 1 headless, Tier 2 H-P-D-I, Tier 3 OMS; có audit/hash, workflow, RLS, WAF, ClamAV. |

## 6. Sau demo

- Lưu log/feedback giám khảo.
- Ghi issue cho lỗi phát hiện.
- Cập nhật runbook + slide.
