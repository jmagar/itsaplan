import { request } from '@/lib/api/core/client';

// The code of an error that a new sign-in to Labby solves.
export const LABBY_SIGN_IN = 'LABBY_SIGN_IN';

// Returns the address to sign in at; Labby sends the user back to /account/labby.
export const startLabbySignIn = (url: string) =>
  request<{ authorizeUrl: string }>('/labby/connection', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });

export const completeLabbySignIn = (answer: { code: string; state: string; iss?: string }) =>
  request<void>('/labby/connection/complete', { method: 'POST', body: JSON.stringify(answer) });

export const forgetLabby = () => request<void>('/labby/connection', { method: 'DELETE' });
