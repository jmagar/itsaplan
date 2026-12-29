import { request } from '@/lib/api/core/client';

// A Roam API client notifications go through, as read from the API: the key is never
// returned, only a flag telling whether one is stored. `roamName` is the Roam it belongs to.
// The instance's is read in god mode, a workspace's own on the workspace.
export interface RoamApp {
  hasApiKey: boolean;
  roamName: string;
}

// A key left out or empty keeps its stored value.
export interface RoamAppPatch {
  apiKey?: string;
}

// The session user's account in one Roam. `available` says whether one of their projects
// sends to it; a connection outlives that until it is disconnected.
export interface RoamAccount {
  roamId: string;
  roamName: string | null;
  available: boolean;
  link: { name: string | null; linkedAt: string } | null;
}

export const listRoamAccounts = () => request<RoamAccount[]>('/roam/accounts');

// The bot sends the member with this email the link that completes the connection.
export const startRoamLink = ({ roamId, email }: { roamId: string; email: string }) =>
  request<void>(`/roam/accounts/${roamId}/link`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });

export const unlinkRoamAccount = (roamId: string) =>
  request<void>(`/roam/accounts/${roamId}`, { method: 'DELETE' });

export const completeRoamLink = (code: string) =>
  request<void>('/roam/accounts/complete', { method: 'POST', body: JSON.stringify({ code }) });
