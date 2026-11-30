<!-- SPDX-License-Identifier: Apache-2.0 -->
# Trợ lý AI (Tier 2 I)

`POST /api/assistant/query` là agent hội thoại read-only: nhận câu hỏi +
các lượt trước, chọn tool khi cần, trả lời có citation và fallback luật.
Assistant **chỉ đọc**, không tự duyệt, không tự chuyển trạng thái.

## Hội thoại

- UI gửi `turns` tối đa 8 lượt gần nhất (`user`/`assistant`, mỗi lượt tối đa
  1000 ký tự, tổng 6000).
- Không dùng key `history`: WAF OWASP CRS rule 930120 coi `.history` là LFI và
  trả 403. Field request vì vậy đặt là `turns`.
- Backend đưa các lượt trước vào prompt nên hỏi tiếp được: “còn đơn nào nữa?”,
  “tại sao?”, “chi tiết đơn đó”.
- Chào hỏi/meta được trả lời tự nhiên, không bắt buộc citation.
- Câu hỏi dữ liệu phải có citation; nếu model không đưa được citation hợp lệ
  thì fallback luật.
- Khi đã gọi tool, citation phải đến từ chính tool đó; citation không liên quan
  bị loại và request fallback luật.
- `taskStats` trong context đếm tổng task quá hạn/sắp hạn; `tasks` chỉ chứa tối
  đa 10 task để giữ prompt gọn. Câu “còn đơn nào khác?” dựa trên `taskStats`,
  không dùng notification cũ.

## Agent tools

Tối đa 3 vòng tool/request:

| Tool | Dữ liệu |
| --- | --- |
| `get_order_detail` | trạng thái, hạn, tổng, SKU/số lượng; không PII |
| `get_order_timeline` | lịch sử trạng thái, không lý do nhạy cảm |
| `get_shipments` | chuyến giao của đơn |
| `get_overdue_tasks` | tổng task quá hạn + tối đa 10 task theo vai |
| `get_pending_approvals` | approval đang chờ |
| `get_low_stock` | SKU tồn thấp |
| `get_archive_summary` | cold data |

Tool không có quyền ghi. Tool lạ/args sai bị chặn; model trả JSON sai thì
fallback luật.

## Nguồn dữ liệu

| Nguồn | Nội dung | Quyền |
| --- | --- | --- |
| `orders` | Đếm theo trạng thái | Vai nội bộ có màn assistant |
| `workflow_instances` + transition | Task quá hạn/sắp hạn theo vai | `WORKFLOW_READ_ROLES` |
| `approvals` | Approval đang chờ | `APPROVAL_READ_ROLES` |
| `bi_recommendations` | Đề xuất BI chờ duyệt | `BI_READ_ROLES` |
| `notifications` | Thông báo caller nhận được | Theo audience role/user |
| `inventory` | SKU tồn thấp | `INVENTORY_READ_ROLES` |
| `archive_runs`/manifest | Cold data summary | `ARCHIVE_READ_ROLES` |

Không đưa vào context nền: phone, address, customer name. Tool đơn chỉ trả
trạng thái/hạn/tổng/SKU/số lượng, không trả PII.

## Trả lời

```json
{
  "answer": "Có 12 task quá hạn...",
  "citations": [
    { "type": "order", "id": "order:DH-1001", "label": "...", "href": "/orders/DH-1001" }
  ],
  "mode": "ai",
  "model": "@cf/qwen/qwen3.8-27b",
  "toolsUsed": ["get_order_detail"],
  "generatedAt": "..."
}
```

- `mode=ai`: model trả JSON hợp lệ; câu dữ liệu phải có citation trong
  context/tool result.
- `mode=rules`: thiếu token, timeout, model lỗi/JSON sai, tool lỗi hoặc
  citation rỗng.
- `toolsUsed`: các tool agent đã gọi; UI hiển thị để thấy đường tra cứu.
- Citation model bịa bị loại; nếu không còn citation hợp lệ thì fallback luật.

## Guardrail

- Chỉ đọc; không gọi tool ghi.
- Không trả PII thô.
- Rate limit 10 câu/phút/user.
- Audit `assistant.query` chỉ ghi mode, số citation, độ dài câu hỏi; không lưu
  nội dung câu hỏi.
- Câu hỏi 3–500 ký tự.

## Cấu hình

```env
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_CHAT_MODEL=@cf/qwen/qwen3.8-27b
```

`CLOUDFLARE_AI_MODEL` vẫn là model 8B cho chuẩn hóa địa chỉ. Assistant dùng
model riêng để tránh tăng chi phí/độ trễ cho mọi lần tách địa chỉ. Với model
Qwen, client tự gửi `enable_thinking=false` để giảm độ trễ và giữ JSON ổn định.

## UI

`/assistant` có ô hỏi, câu hỏi gợi ý, câu trả lời, badge AI/Luật, model và
citation link tới đơn/duyệt/BI/thông báo/kho/cold data.

## Giới hạn

- Retrieval bằng query/tóm tắt, chưa dùng vector DB.
- Chưa stream câu trả lời.
- Chưa có evaluation tự động cho chất lượng câu trả lời.
- Model phụ thuộc Cloudflare Workers AI; fallback luật là đường dự phòng.
