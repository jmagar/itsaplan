import type { CredentialCheck, ToolConfig } from '../../types';
import { roamHeaders } from './client';

// token.info needs no scope. Roam answers a key it does not accept with 401.
export async function verifyRoam(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const res = await fetch('https://api.ro.am/v1/token.info', {
    headers: roamHeaders(credential),
    signal,
  });
  if (res.ok) return 'valid';
  return res.status === 401 ? 'rejected' : 'unavailable';
}
