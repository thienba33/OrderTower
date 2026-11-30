// SPDX-License-Identifier: Apache-2.0

export type AssistantMode = 'ai' | 'rules';

export type AssistantCitationType =
  | 'summary'
  | 'order'
  | 'approval'
  | 'recommendation'
  | 'notification'
  | 'inventory'
  | 'archive';

export interface AssistantCitation {
  type: AssistantCitationType;
  id: string;
  label: string;
  href: string;
}

export interface AssistantHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantAnswer {
  answer: string;
  citations: AssistantCitation[];
  mode: AssistantMode;
  model: string | null;
  toolsUsed: string[];
  generatedAt: string;
}

export interface AssistantQuestionInput {
  question?: unknown;
  // Không dùng key `history`: WAF CRS 930120 coi `.history` là LFI và trả 403.
  turns?: unknown;
}
