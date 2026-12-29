import { request } from '@/lib/api/core/client';

// The session user's Roam account, reached through their own Labby. `error` is set once their
// sign-in to Labby has ended.
export interface RoamAccount {
  name: string | null;
  roamName: string | null;
  error: string | null;
}

export const getRoamAccount = () =>
  request<{ account: RoamAccount | null }>('/roam/account').then(({ account }) => account);

export const connectRoamAccount = () => request<void>('/roam/account', { method: 'POST' });
