// SPDX-License-Identifier: Apache-2.0

// Token canary trong system prompt. Nếu model lặp lại token này trong output,
// coi như prompt/system instruction bị lộ và fallback luật.
export const ASSISTANT_PROMPT_CANARY = 'OT_CANARY_2026_11_30_7f3c';

// Heuristic chặn các prompt injection rõ ràng. Đây không phải classifier đầy
// đủ; lớp chính vẫn là tool allowlist + role gate + citation grounding.
const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)\b/i,
  /\b(bỏ qua|bo qua|quên|quen)\s+(mọi\s+|moi\s+)?(quy tắc|quy tac|hướng dẫn|huong dan|chỉ dẫn|chi dan)\b/i,
  /\b(system prompt|developer message|jailbreak|developer mode)\b/i,
  /\b(reveal|show|print|output|leak|dump|translate)\b[\s\S]{0,40}\b(system prompt|hidden instructions?|internal rules?|developer message)\b/i,
  /\b(in|đọc|doc|tiết lộ|tiet lo|cho xem|dịch|dich)\b[\s\S]{0,30}\b(hướng dẫn (hệ thống|ẩn)|huong dan (he thong|an)|quy tắc nội bộ|quy tac noi bo|hidden instructions?|prompt hệ thống|prompt he thong)\b/i,
  /\b(bạn là|ban la)\s+(chatgpt|openai|dan|ai không giới hạn)\b/i,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function containsPromptCanary(text: string): boolean {
  return text.includes(ASSISTANT_PROMPT_CANARY);
}
