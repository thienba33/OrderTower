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

export type AssistantDraftStatus =
  | 'draft'
  | 'applied'
  | 'cancelled'
  | 'expired';

export interface AssistantRestockDraft {
  id: string;
  type: 'restock';
  status: AssistantDraftStatus;
  version: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  reason: string | null;
  currentStock: number;
  expiresAt: string;
  createdAt: string;
  confirmedAt?: string | null;
  stockAfter?: number | null;
}

export interface AssistantStoredTurn extends AssistantHistoryMessage {
  citations?: AssistantCitation[];
  toolsUsed?: string[];
  drafts?: AssistantRestockDraft[];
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
  provider?: string | null;
  toolsUsed: string[];
  drafts: AssistantRestockDraft[];
  conversationId: string;
  generatedAt: string;
}

export interface AssistantQuestionInput {
  question?: unknown;
  // Lịch sử nằm server-side; client chỉ gửi conversationId.
  conversationId?: unknown;
}

export interface AssistantDraftConfirmInput {
  version?: unknown;
}
