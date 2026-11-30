// SPDX-License-Identifier: Apache-2.0
import type { AssistantDraftStatus } from './assistant.types';

export type AssistantWriteAction = 'confirm' | 'cancel';

const TRANSITIONS: Record<
  AssistantWriteAction,
  readonly AssistantDraftStatus[]
> = {
  confirm: ['draft'],
  cancel: ['draft'],
};

export function canTransition(
  status: AssistantDraftStatus,
  action: AssistantWriteAction,
): boolean {
  return TRANSITIONS[action].includes(status);
}

export function isDraftExpired(
  expiresAt: string,
  now = Date.now(),
): boolean {
  const time = Date.parse(expiresAt);
  return Number.isFinite(time) && time <= now;
}
