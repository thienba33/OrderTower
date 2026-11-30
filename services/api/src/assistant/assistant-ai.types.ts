// SPDX-License-Identifier: Apache-2.0

export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  neurons: number;
}

export interface AiChatResult {
  text: string;
  usage: AiUsage;
  provider: string;
  model: string;
}

export type AssistantAiRole = 'system' | 'user' | 'assistant';

export interface AssistantAiMessage {
  role: AssistantAiRole;
  content: string;
}

export interface AssistantAiClient {
  readonly enabled: boolean;
  readonly available: boolean;
  readonly modelName: string;
  readonly providerName: string;
  chat(
    messages: AssistantAiMessage[],
    maxTokens?: number,
  ): Promise<string | null>;
  chatWithUsage(
    messages: AssistantAiMessage[],
    maxTokens?: number,
  ): Promise<AiChatResult | null>;
}
