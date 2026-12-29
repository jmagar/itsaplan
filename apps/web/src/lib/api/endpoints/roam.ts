import { request } from '@/lib/api/core/client';

// The session user's Roam account, reached through their own Labby. `error` is set once their
// sign-in to Labby has ended.
export interface RoamAccount {
  name: string | null;
  roamName: string | null;
  error: string | null;
}

// `hasBot`: a workspace of the user has a Roam bot, which writes to them without an account.
export const getRoamAccount = () =>
  request<{ account: RoamAccount | null; hasBot: boolean }>('/roam/account');

export const connectRoamAccount = () => request<void>('/roam/account', { method: 'POST' });

export const disconnectRoamAccount = () => request<void>('/roam/account', { method: 'DELETE' });
