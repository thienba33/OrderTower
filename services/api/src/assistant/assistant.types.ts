// SPDX-License-Identifier: Apache-2.0

export type AssistantMode = 'ai' | 'rules';

export type AssistantCitationType =
  | 'summary'
  | 'order'
  | 'approval'
  | 'recommendation'
  | 'notification'
  | 'inventory'
  | 'archive'
  | 'fleet';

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

export interface AssistantStoredTurn extends AssistantHistoryMessage {
  citations?: AssistantCitation[];
  toolsUsed?: string[];
  mode?: AssistantMode;
  model?: string | null;
  generatedAt?: string;
}

export interface AssistantConversationView {
  conversationId: string;
  turns: AssistantStoredTurn[];
}

export interface AssistantAnswer {
  answer: string;
  citations: AssistantCitation[];
  mode: AssistantMode;
  model: string | null;
  toolsUsed: string[];
  conversationId: string;
  generatedAt: string;
}

export interface AssistantQuestionInput {
  question?: unknown;
  // Lịch sử nằm server-side; client chỉ gửi conversationId.
  conversationId?: unknown;
}
