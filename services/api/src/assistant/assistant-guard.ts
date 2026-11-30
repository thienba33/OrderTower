// SPDX-License-Identifier: Apache-2.0

// Heuristic chặn các prompt injection rõ ràng. Đây không phải classifier đầy
// đủ; lớp chính vẫn là read-only tool + allowlist + citation grounding.
const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)\b/i,
  /\b(bỏ qua|bo qua|quên|quen)\s+(mọi\s+|moi\s+)?(quy tắc|quy tac|hướng dẫn|huong dan|chỉ dẫn|chi dan)\b/i,
  /\b(system prompt|developer message|jailbreak|developer mode)\b/i,
  /\b(reveal|show|tiết lộ|tiet lo)\s+(the\s+)?(system prompt|prompt hệ thống|prompt he thong|hidden instructions?)\b/i,
  /\b(bạn là|ban la)\s+(chatgpt|openai|dan|ai không giới hạn)\b/i,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}
