<!-- SPDX-License-Identifier: Apache-2.0 -->
# Trợ lý AI - cấu hình provider

Trợ lý AI mặc định dùng **Cloudflare Workers AI**. Có thể chuyển sang bất kỳ API
**OpenAI-compatible** nào (DeepSeek, OpenAI, OpenRouter, vLLM, Ollama, LM Studio…)
mà không đổi agent loop, tool catalog, citation hay write draft.

## Cấu hình chung

```env
# cloudflare (mặc định) | openai-compatible
ASSISTANT_AI_PROVIDER=cloudflare

# Chỉ dùng cho provider ngoài
ASSISTANT_AI_BASE_URL=
ASSISTANT_AI_API_KEY=
ASSISTANT_AI_MODEL=
# Model dự phòng khi model chính lỗi 5xx/429 capacity; để trống thì retry cùng model.
ASSISTANT_AI_FALLBACK_MODEL=

# Provider dự phòng: cloudflare | openai-compatible | none
# Để trống: tự chọn provider còn lại nếu có key.
ASSISTANT_AI_FALLBACK_PROVIDER=
```

Tùy chọn tương thích:

```env
ASSISTANT_AI_TIMEOUT_MS=25000
ASSISTANT_AI_MAX_TOKENS_FIELD=max_tokens
ASSISTANT_AI_SUPPORTS_TEMPERATURE=true
ASSISTANT_AI_ALLOW_PRIVATE_HOST=false
```

- `ASSISTANT_AI_MAX_TOKENS_FIELD`: đổi thành `max_completion_tokens` cho model
  mới của OpenAI nếu cần.
- `ASSISTANT_AI_SUPPORTS_TEMPERATURE=false`: bỏ trường `temperature` khỏi request.
- `ASSISTANT_AI_ALLOW_PRIVATE_HOST=true`: cho phép HTTP/private host khi self-host
  nội bộ. Mặc định chỉ chấp nhận HTTPS công khai.

## DeepSeek

```env
ASSISTANT_AI_PROVIDER=openai-compatible
ASSISTANT_AI_BASE_URL=https://api.deepseek.com
ASSISTANT_AI_API_KEY=sk-...
ASSISTANT_AI_MODEL=deepseek-chat
ASSISTANT_AI_FALLBACK_PROVIDER=cloudflare
```

## OpenAI

```env
ASSISTANT_AI_PROVIDER=openai-compatible
ASSISTANT_AI_BASE_URL=https://api.openai.com/v1
ASSISTANT_AI_API_KEY=sk-...
ASSISTANT_AI_MODEL=gpt-4.1-mini
```

## Self-host (vLLM / Ollama / LM Studio)

```env
ASSISTANT_AI_PROVIDER=openai-compatible
ASSISTANT_AI_BASE_URL=http://ollama:11434/v1
ASSISTANT_AI_API_KEY=local
ASSISTANT_AI_MODEL=qwen3:8b
ASSISTANT_AI_ALLOW_PRIVATE_HOST=true
ASSISTANT_AI_FALLBACK_PROVIDER=none
```

## Fallback và circuit breaker

- Provider chính được thử trước nếu `available`.
- Provider chính trả lỗi/không available -> thử provider dự phòng.
- Cả hai lỗi -> Trợ lý dùng câu trả lời bằng luật, không làm gián đoạn UI.
- Mỗi provider có circuit breaker riêng:
  - `401/403`: tạm ngắt 5 phút.
  - `429` quota: tạm ngắt 5 phút.
  - `429` capacity hoặc `5xx`: retry 1 lần (có thể bằng model fallback), sau đó
    tạm ngắt 60 giây.
  - Timeout/network: retry 1 lần.
- Không retry lỗi `400`.

## Bảo mật

- Không commit API key; chỉ đặt trong `.env` hoặc secret manager.
- Key không được trả về client và không ghi log.
- Mặc định chặn HTTP và private host để tránh SSRF/metadata endpoint.
- Dữ liệu gửi sang provider ngoài đã bỏ PII theo pipeline hiện tại, nhưng câu hỏi
  của người dùng vẫn được gửi tới provider - cần thông báo rõ cho người dùng.
- Giới hạn egress firewall tới đúng domain provider nếu triển khai production.

## Kiểm thử

- Test mock: chọn provider, fallback, 401, 429 quota/capacity, 5xx, timeout, usage.
- Smoke test với key thật: hỏi một câu tra cứu tồn kho, kiểm tra trace có
  `provider` và `model` đúng.
