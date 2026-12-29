import { ApiError } from '@/lib/api/core/client';
import { LABBY_MOVE_ACCOUNT } from '@/lib/api/endpoints/labby';

export interface AccountToPick {
  // The agent that needs one.
  provider: string;
  choices: { id: string; label: string; about?: string }[];
}

// What a move that was refused for its account offers instead.
export function accountToPick(error: unknown): AccountToPick | null {
  if (!(error instanceof ApiError) || error.code !== LABBY_MOVE_ACCOUNT) return null;
  const { provider, choices } = (error.body ?? {}) as Partial<AccountToPick>;
  return provider && choices?.length ? { provider, choices } : null;
}
