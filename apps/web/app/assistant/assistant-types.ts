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

export interface ApiAssistantStoredTurn {
  role: "user" | "assistant";
  content: string;
  citations?: ApiAssistantCitation[];
  toolsUsed?: string[];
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
  conversationId: string;
  generatedAt: string;
}
