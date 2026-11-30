// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { DbService } from '../db/db.service';
import { redactPii } from './assistant-redaction';
import type {
  AssistantStoredTurn,
  AssistantConversationView,
} from './assistant.types';

const DEFAULT_TTL_MINUTES = 1440;
const MAX_STORED_TURNS = 20;
const MAX_STORED_CONTENT = 4000;
const CLEANUP_INTERVAL_MS = 60 * 60_000;
const CONVERSATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function ttlMinutes(): number {
  const text = (
    process.env.ASSISTANT_CONVERSATION_TTL_MINUTES ?? ''
  ).trim();
  if (text === '') {
    return DEFAULT_TTL_MINUTES;
  }
  const raw = Number(text);
  if (!Number.isFinite(raw)) {
    return DEFAULT_TTL_MINUTES;
  }
  return Math.min(10_080, Math.max(15, Math.floor(raw)));
}

function parseTurns(value: unknown): AssistantStoredTurn[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const turns: AssistantStoredTurn[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const role = record.role;
    const content = record.content;
    if (
      (role !== 'user' && role !== 'assistant') ||
      typeof content !== 'string' ||
      content.trim() === ''
    ) {
      continue;
    }
    const turn: AssistantStoredTurn = {
      role,
      content: content.slice(0, MAX_STORED_CONTENT),
    };
    if (role === 'assistant') {
      if (Array.isArray(record.citations)) {
        turn.citations = record.citations as AssistantStoredTurn['citations'];
      }
      if (Array.isArray(record.toolsUsed)) {
        turn.toolsUsed = record.toolsUsed.filter(
          (tool): tool is string => typeof tool === 'string',
        );
      }
      if (Array.isArray(record.drafts)) {
        turn.drafts = record.drafts.filter(
          (draft) =>
            draft &&
            typeof draft === 'object' &&
            typeof (draft as { id?: unknown }).id === 'string',
        ) as AssistantStoredTurn['drafts'];
      }
      if (record.mode === 'ai' || record.mode === 'rules') {
        turn.mode = record.mode;
      }
      if (typeof record.model === 'string' || record.model === null) {
        turn.model = record.model as string | null;
      }
      if (typeof record.generatedAt === 'string') {
        turn.generatedAt = record.generatedAt;
      }
    }
    turns.push(turn);
  }
  return turns;
}

function sanitizeTurn(turn: AssistantStoredTurn): AssistantStoredTurn {
  return {
    ...turn,
    content: redactPii(turn.content).slice(0, MAX_STORED_CONTENT),
  };
}

@Injectable()
export class AssistantConversationService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AssistantConversationService.name);
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(private readonly db: DbService) {}

  onModuleInit(): void {
    this.cleanupTimer = setInterval(() => {
      void this.cleanup();
    }, CLEANUP_INTERVAL_MS);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  async getOrCreate(
    caller: Caller,
    requestedId?: string,
  ): Promise<{ conversationId: string; turns: AssistantStoredTurn[] }> {
    if (requestedId && CONVERSATION_ID_PATTERN.test(requestedId)) {
      const turns = await this.load(caller, requestedId);
      if (turns) {
        return { conversationId: requestedId, turns };
      }
    }
    const conversationId = randomUUID();
    const expiresAt = new Date(
      Date.now() + ttlMinutes() * 60_000,
    ).toISOString();
    await this.db.query(
      `INSERT INTO assistant_conversations (id, user_id, expires_at)
       VALUES ($1, $2, $3)`,
      [conversationId, caller.userId, expiresAt],
    );
    return { conversationId, turns: [] };
  }

  async get(
    caller: Caller,
    conversationId: string,
  ): Promise<AssistantConversationView> {
    if (!CONVERSATION_ID_PATTERN.test(conversationId)) {
      throw new NotFoundException('Không tìm thấy hội thoại.');
    }
    const turns = await this.load(caller, conversationId);
    if (!turns) {
      throw new NotFoundException('Không tìm thấy hội thoại.');
    }
    return { conversationId, turns };
  }

  async append(
    caller: Caller,
    conversationId: string,
    userTurn: AssistantStoredTurn,
    assistantTurn: AssistantStoredTurn,
  ): Promise<void> {
    const expiresAt = new Date(
      Date.now() + ttlMinutes() * 60_000,
    ).toISOString();
    await this.db.withTransaction(async (client) => {
      const result = await client.query(
        `SELECT turns FROM assistant_conversations
         WHERE id = $1 AND user_id = $2 AND expires_at > now()
         FOR UPDATE`,
        [conversationId, caller.userId],
      );
      if (!result.rows[0]) {
        throw new NotFoundException(
          'Hội thoại không tồn tại hoặc đã hết hạn.',
        );
      }
      const existing = parseTurns(
        (result.rows[0] as { turns?: unknown }).turns,
      );
      const merged = [
        ...existing,
        sanitizeTurn(userTurn),
        sanitizeTurn(assistantTurn),
      ].slice(-MAX_STORED_TURNS);
      await client.query(
        `UPDATE assistant_conversations
         SET turns = $3::jsonb,
             updated_at = now(),
             expires_at = $4
         WHERE id = $1 AND user_id = $2`,
        [conversationId, caller.userId, JSON.stringify(merged), expiresAt],
      );
    });
  }

  async cleanup(): Promise<void> {
    try {
      await this.db.query(
        'DELETE FROM assistant_conversations WHERE expires_at < now()',
      );
    } catch (error) {
      this.logger.warn(
        `Không dọn được hội thoại hết hạn: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async load(
    caller: Caller,
    conversationId: string,
  ): Promise<AssistantStoredTurn[] | null> {
    const result = await this.db.query(
      `SELECT turns FROM assistant_conversations
       WHERE id = $1 AND user_id = $2 AND expires_at > now()`,
      [conversationId, caller.userId],
    );
    if (!result.rows[0]) {
      return null;
    }
    return parseTurns((result.rows[0] as { turns?: unknown }).turns);
  }
}
