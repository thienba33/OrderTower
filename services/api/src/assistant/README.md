<!-- SPDX-License-Identifier: Apache-2.0 -->
# Trợ lý AI (Tier 2 I)

`POST /api/assistant/query` trả lời câu hỏi vận hành dựa trên dữ liệu thật,
có citation và fallback luật. Assistant **chỉ đọc**, không tự duyệt, không
tự chuyển trạng thái.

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

Không đưa vào context: phone, address, customer name, items thô.

## Trả lời

```json
{
  "answer": "Có 12 task quá hạn...",
  "citations": [
    { "type": "order", "id": "order:DH-1001", "label": "...", "href": "/orders/DH-1001" }
  ],
  "mode": "ai",
  "model": "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "generatedAt": "..."
}
```

- `mode=ai`: model trả JSON hợp lệ và citation ID có trong context.
- `mode=rules`: thiếu token, timeout, model lỗi/JSON sai, hoặc citation rỗng.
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
CLOUDFLARE_CHAT_MODEL=@cf/meta/llama-3.3-70b-instruct-fp8-fast
```

`CLOUDFLARE_AI_MODEL` vẫn là model 8B cho chuẩn hóa địa chỉ. Assistant dùng
model riêng để tránh tăng chi phí/độ trễ cho mọi lần tách địa chỉ.

## UI

`/assistant` có ô hỏi, câu hỏi gợi ý, câu trả lời, badge AI/Luật, model và
citation link tới đơn/duyệt/BI/thông báo/kho/cold data.

## Giới hạn

- Retrieval bằng query/tóm tắt, chưa dùng vector DB.
- Chưa stream câu trả lời.
- Chưa có evaluation tự động cho chất lượng câu trả lời.
- Model phụ thuộc Cloudflare Workers AI; fallback luật là đường dự phòng.
