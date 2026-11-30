// SPDX-License-Identifier: Apache-2.0

export type AssistantCitationType =
  | "summary"
  | "order"
  | "approval"
  | "recommendation"
  | "notification"
  | "inventory"
  | "archive";

export interface ApiAssistantCitation {
  type: AssistantCitationType;
  id: string;
  label: string;
  href: string;
}

export interface ApiAssistantAnswer {
  answer: string;
  citations: ApiAssistantCitation[];
  mode: "ai" | "rules";
  model: string | null;
  toolsUsed: string[];
  generatedAt: string;
}
