import { randomBytes } from 'node:crypto';
import { HostNotFoundError, pinnedFetch, UrlNotAllowedError } from '@repo/net';
import { LabbyError } from './error';

// The OAuth sign-in to a person's Labby: authorization code with PKCE, as a public client
// that registers itself. Labby's agent host takes only an administrator's sign-in for its own
// address, so both are asked for.

const SCOPES = 'lab:read lab:admin';
const ADMIN_SCOPE = 'lab:admin';
const TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 64 * 1024;

export interface LabbyGrant {
  clientId: string;
  tokenEndpoint: string;
  revocationEndpoint: string | null;
  accessToken: string;
  refreshToken: string | null;
  // When the access token ends, in ms since the epoch.
  expiresAt: number;
}

// What the way back from Labby needs, kept while the person is there.
export interface PendingSignIn {
  url: string;
  state: string;
  verifier: string;
  clientId: string;
  tokenEndpoint: string;
  revocationEndpoint: string | null;
  redirectUri: string;
  startedAt: number;
}

// The sign-in no longer works: only the person can put that right.
export class SignInEndedError extends Error {}

const random = () => randomBytes(32).toString('base64url');

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

async function ask(
  url: string,
  init: Parameters<typeof pinnedFetch>[1],
): Promise<{ status: number; body: Record<string, unknown> }> {
  let res: Response;
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    res = await pinnedFetch(url, { signal, maxBytes: MAX_ANSWER_BYTES, ...init });
  } catch (error) {
    if (error instanceof UrlNotAllowedError && !(error instanceof HostNotFoundError)) {
      throw new LabbyError(400, error.message);
    }
    throw new LabbyError(502, 'Labby could not be reached', 'LABBY_UNREACHABLE');
  }
  const body: unknown = await res.json().catch(() => null);
  return {
    status: res.status,
    body: body && typeof body === 'object' ? (body as Record<string, unknown>) : {},
  };
}

// The address of a Labby as a person enters it. Its MCP address is what most people have at
// hand, so that is taken too.
export function labbyUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new LabbyError(400, "Enter Labby's address, such as https://labby.example.com");
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (url.username || url.password || url.search || url.hash || !['', '/mcp'].includes(path)) {
    throw new LabbyError(400, "Enter only Labby's address, without a path");
  }
  return url.origin;
}

// Where Labby signs people in. Each address is on Labby's own origin, so a tampered answer
// cannot send the grant elsewhere.
async function discover(url: string) {
  const { status, body } = await ask(`${url}/.well-known/oauth-authorization-server`, {});
  const authorize = text(body.authorization_endpoint);
  const token = text(body.token_endpoint);
  if (status !== 200 || !authorize || !token) {
    throw new LabbyError(400, 'There is no Labby with sign-in at this address');
  }
  const register = text(body.registration_endpoint);
  if (!register) {
    throw new LabbyError(400, 'This Labby lets no application register itself');
  }
  const revoke = text(body.revocation_endpoint);
  for (const endpoint of [authorize, token, register, revoke]) {
    if (endpoint && (!URL.canParse(endpoint) || new URL(endpoint).origin !== url)) {
      throw new LabbyError(400, `Labby signs people in at another address. Enter that one instead`);
    }
  }
  return { authorize, token, register, revoke };
}

async function registerClient(endpoint: string, redirectUri: string): Promise<string> {
  const { status, body } = await ask(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ redirect_uris: [redirectUri] }),
  });
  const clientId = text(body.client_id);
  if (status < 300 && clientId) return clientId;
  if (status >= 400 && status < 500 && status !== 429) {
    throw new LabbyError(
      400,
      `Labby does not allow this instance yet. Add ${redirectUri} to LABBY_AUTH_ALLOWED_REDIRECT_URIS on that Labby`,
      'LABBY_REDIRECT_REFUSED',
    );
  }
  throw new LabbyError(502, 'Labby could not register this instance', 'LABBY_UNREACHABLE');
}

export async function startSignIn(
  url: string,
  redirectUri: string,
): Promise<{ authorizeUrl: string; pending: PendingSignIn }> {
  const endpoints = await discover(url);
  const clientId = await registerClient(endpoints.register, redirectUri);
  const verifier = random();
  const state = random();
  const authorizeUrl = new URL(endpoints.authorize);
  authorizeUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: SCOPES,
    resource: `${url}/mcp`,
    code_challenge: new Bun.CryptoHasher('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return {
    authorizeUrl: authorizeUrl.href,
    pending: {
      url,
      state,
      verifier,
      clientId,
      tokenEndpoint: endpoints.token,
      revocationEndpoint: endpoints.revoke,
      redirectUri,
      startedAt: Date.now(),
    },
  };
}

type Client = Pick<LabbyGrant, 'clientId' | 'tokenEndpoint' | 'revocationEndpoint'>;

async function requestToken(
  client: Client,
  form: Record<string, string>,
): Promise<{ grant: LabbyGrant; scopes: string[] }> {
  const { status, body } = await ask(client.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: client.clientId, ...form }).toString(),
  });
  const accessToken = text(body.access_token);
  if (status === 200 && accessToken) {
    return {
      grant: {
        clientId: client.clientId,
        tokenEndpoint: client.tokenEndpoint,
        revocationEndpoint: client.revocationEndpoint,
        accessToken,
        refreshToken: text(body.refresh_token),
        expiresAt: Date.now() + (Number(body.expires_in) || 0) * 1000,
      },
      scopes: (text(body.scope) ?? '').split(' '),
    };
  }
  // Labby answered that the grant is over. Anything else may work the next time.
  if (status === 400 || status === 401 || status === 403) {
    throw new SignInEndedError('Labby ended this sign-in');
  }
  throw new LabbyError(502, 'Labby could not finish the sign-in', 'LABBY_UNREACHABLE');
}

export async function finishSignIn(pending: PendingSignIn, code: string): Promise<LabbyGrant> {
  const { grant, scopes } = await requestToken(pending, {
    grant_type: 'authorization_code',
    code,
    code_verifier: pending.verifier,
    redirect_uri: pending.redirectUri,
    resource: `${pending.url}/mcp`,
  });
  if (!scopes.includes(ADMIN_SCOPE)) {
    await revokeGrant(grant);
    throw new LabbyError(
      403,
      'You are no administrator of this Labby, and only an administrator may run agents there',
      'LABBY_NOT_ADMIN',
    );
  }
  return grant;
}

export async function refreshGrant(url: string, grant: LabbyGrant): Promise<LabbyGrant> {
  if (!grant.refreshToken) throw new SignInEndedError('Labby gave no way to renew this sign-in');
  const { grant: next } = await requestToken(grant, {
    grant_type: 'refresh_token',
    refresh_token: grant.refreshToken,
    resource: `${url}/mcp`,
  });
  return { ...next, refreshToken: next.refreshToken ?? grant.refreshToken };
}

// Best effort: the grant is forgotten here either way, and ends by itself there.
export async function revokeGrant(grant: LabbyGrant): Promise<void> {
  const token = grant.refreshToken ?? grant.accessToken;
  if (!grant.revocationEndpoint) return;
  await ask(grant.revocationEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: grant.clientId, token }).toString(),
  }).catch((error: unknown) => console.error('[labby] could not end a sign-in:', error));
}
