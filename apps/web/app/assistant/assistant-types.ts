// SPDX-License-Identifier: Apache-2.0

export type AssistantCitationType =
  | "summary"
  | "order"
  | "approval"
  | "recommendation"
  | "notification"
  | "inventory"
  | "archive"
  | "fleet";

export interface ApiAssistantCitation {
  type: AssistantCitationType;
  id: string;
  label: string;
  href: string;
}

export interface ApiAssistantRestockDraft {
  id: string;
  type: "restock";
  status: "draft" | "applied" | "cancelled" | "expired";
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

export interface ApiAssistantOrderCancelDraft {
  id: string;
  type: "order-cancel";
  status: "draft" | "applied" | "cancelled" | "expired";
  version: number;
  orderId: string;
  fromState: string;
  reason: string;
  expiresAt: string;
  createdAt: string;
  confirmedAt?: string | null;
  toState?: string | null;
}

export type ApiAssistantDraft =
  | ApiAssistantRestockDraft
  | ApiAssistantOrderCancelDraft;

export interface ApiAssistantStoredTurn {
  role: "user" | "assistant";
  content: string;
  citations?: ApiAssistantCitation[];
  toolsUsed?: string[];
  drafts?: ApiAssistantDraft[];
  mode?: "ai" | "rules";
  model?: string | null;
  generatedAt?: string;
}

export interface ApiAssistantConversation {
  conversationId: string;
  turns: ApiAssistantStoredTurn[];
}

export interface ApiAssistantAnswer {
  answer: string;
  citations: ApiAssistantCitation[];
  mode: "ai" | "rules";
  model: string | null;
  toolsUsed: string[];
  drafts: ApiAssistantDraft[];
  conversationId: string;
  generatedAt: string;
}
