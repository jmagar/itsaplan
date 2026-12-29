import { timingSafeEqual } from 'node:crypto';
import { decryptSecret, encryptSecret } from '@repo/crypto';
import { db, labbyConnection } from '@repo/db';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { LabbyError } from './error';
import {
  finishSignIn,
  labbyUrl,
  refreshGrant,
  revokeGrant,
  SignInEndedError,
  startSignIn,
  type LabbyGrant,
  type PendingSignIn,
} from './oauth';

// A person's connection to their Labby: one row, whose secret holds the grant and the sign-in
// under way.

interface Secret {
  // The Labby the grant is for, which a new sign-in to another one does not change.
  grant?: LabbyGrant;
  pending?: PendingSignIn;
}

export interface LabbyConnection {
  url: string;
  connectedAt: string;
  // Why the sign-in no longer works. The person has to sign in again.
  error: string | null;
}

const SIGN_IN_MINUTES = 15;
// An access token is renewed this long before it ends.
const RENEW_AHEAD_MS = 60_000;
// Longer than a renewal can take, so a claim outlives only a process that died.
const RENEWAL_SECONDS = 30;
const RENEWAL_POLL_MS = 250;

type Row = typeof labbyConnection.$inferSelect;

const secretOf = (row: Row): Secret =>
  JSON.parse(
    decryptSecret({
      ciphertext: row.secretCiphertext,
      iv: row.secretIv,
      authTag: row.secretAuthTag,
    }),
  ) as Secret;

function sealed(secret: Secret) {
  const enc = encryptSecret(JSON.stringify(secret));
  return { secretCiphertext: enc.ciphertext, secretIv: enc.iv, secretAuthTag: enc.authTag };
}

async function rowOf(userId: string): Promise<Row | undefined> {
  const [row] = await db.select().from(labbyConnection).where(eq(labbyConnection.userId, userId));
  return row;
}

// The page of the web app Labby sends the person back to, with the answer in its query.
function redirectUri(): string {
  const app = process.env.APP_URL?.split(',')[0]?.trim() || 'http://localhost:3001';
  return `${app.replace(/\/+$/, '')}/account/labby`;
}

export async function getConnection(userId: string): Promise<LabbyConnection | null> {
  const row = await rowOf(userId);
  if (!row?.connectedAt) return null;
  return { url: row.url, connectedAt: row.connectedAt.toISOString(), error: row.lastError };
}

export async function startConnection(
  userId: string,
  rawUrl: string,
): Promise<{ authorizeUrl: string }> {
  const { authorizeUrl, pending } = await startSignIn(labbyUrl(rawUrl), redirectUri());
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(labbyConnection)
      .where(eq(labbyConnection.userId, userId))
      .for('update');
    const secret = sealed({ grant: row && secretOf(row).grant, pending });
    if (row) {
      await tx.update(labbyConnection).set(secret).where(eq(labbyConnection.userId, userId));
    } else {
      await tx
        .insert(labbyConnection)
        .values({ userId, url: pending.url, ...secret })
        .onConflictDoUpdate({ target: labbyConnection.userId, set: secret });
    }
  });
  return { authorizeUrl };
}

const same = (a: string, b: string): boolean => {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
};

// Finishes the sign-in the person started here. It is taken off the row before the code is
// used, so an answer counts once.
export async function completeConnection(
  userId: string,
  answer: { code: string; state: string; iss?: string },
): Promise<LabbyConnection> {
  const { pending, grant: previous } = await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(labbyConnection)
      .where(eq(labbyConnection.userId, userId))
      .for('update');
    const secret = row ? secretOf(row) : {};
    const open = secret.pending;
    const fresh = open && open.startedAt > Date.now() - SIGN_IN_MINUTES * 60_000;
    // Labby names itself in its answer, so that one of another server is not taken for its.
    if (!fresh || !same(open.state, answer.state) || (answer.iss && answer.iss !== open.url)) {
      throw new LabbyError(400, 'This sign-in is over. Start it again', 'LABBY_SIGN_IN_OVER');
    }
    await tx
      .update(labbyConnection)
      .set(sealed({ grant: secret.grant }))
      .where(eq(labbyConnection.userId, userId));
    return { pending: open, grant: secret.grant };
  });
  const grant = await finishSignIn(pending, answer.code).catch((error: unknown) => {
    if (!(error instanceof SignInEndedError)) throw error;
    throw new LabbyError(400, 'This sign-in is over. Start it again', 'LABBY_SIGN_IN_OVER');
  });
  const connectedAt = new Date();
  const [connected] = await db
    .update(labbyConnection)
    .set({ url: pending.url, ...sealed({ grant }), connectedAt, lastError: null })
    .where(eq(labbyConnection.userId, userId))
    .returning({ userId: labbyConnection.userId });
  if (!connected) {
    // The person disconnected while Labby answered.
    await revokeGrant(grant);
    throw new LabbyError(400, 'This sign-in is over. Start it again', 'LABBY_SIGN_IN_OVER');
  }
  if (previous) await revokeGrant(previous);
  return { url: pending.url, connectedAt: connectedAt.toISOString(), error: null };
}

export async function removeConnection(userId: string): Promise<void> {
  const [row] = await db
    .delete(labbyConnection)
    .where(eq(labbyConnection.userId, userId))
    .returning();
  const grant = row && secretOf(row).grant;
  // Not waited for: a Labby that is switched off holds nobody up here.
  if (grant) void revokeGrant(grant);
}

const needsSignIn = (message: string) => new LabbyError(409, message, 'LABBY_SIGN_IN');

export interface LabbyAccess {
  url: string;
  token: string;
  // Tells this sign-in from the ones before and after it.
  signIn: string;
}

// Which sign-in is in force, or null for a person without one.
export async function currentSignIn(userId: string): Promise<string | null> {
  const row = await rowOf(userId);
  return row ? signInOf(row) : null;
}

const signInOf = (row: Row): string | null =>
  row.connectedAt && `${row.url} ${row.connectedAt.toISOString()}`;

const renewals = new Map<string, Promise<LabbyAccess>>();

// The person's Labby and an access token for it, renewed when it is about to end or when Labby
// refused `refused`.
export async function labbyAccess(userId: string, refused?: string): Promise<LabbyAccess> {
  const ready = usable(await rowOf(userId), refused);
  if (ready) return ready;
  // A Labby that answers slowly holds up its own person once, not each of their requests.
  let renewal = renewals.get(userId);
  if (!renewal) {
    renewal = renew(userId, refused).finally(() => renewals.delete(userId));
    renewals.set(userId, renewal);
  }
  return renewal;
}

function usable(row: Row | undefined, refused?: string): LabbyAccess | null {
  const grant = row && secretOf(row).grant;
  if (!row?.connectedAt || !grant) throw needsSignIn('Connect your Labby first');
  if (row.lastError) throw needsSignIn('Your sign-in to Labby ended. Sign in again');
  const good = grant.expiresAt - RENEW_AHEAD_MS > Date.now() && grant.accessToken !== refused;
  return good ? { url: row.url, token: grant.accessToken, signIn: signInOf(row)! } : null;
}

// A refresh token works once, so one process renews and the others wait for what it stores. No
// transaction is held meanwhile: Labby may take as long as it likes to answer.
async function renew(userId: string, refused?: string): Promise<LabbyAccess> {
  for (;;) {
    const [claimed] = await db
      .update(labbyConnection)
      .set({ renewingUntil: sql`now() + make_interval(secs => ${RENEWAL_SECONDS})` })
      .where(
        and(
          eq(labbyConnection.userId, userId),
          or(isNull(labbyConnection.renewingUntil), lt(labbyConnection.renewingUntil, sql`now()`)),
        ),
      )
      .returning();
    // Another process may have stored a new one just before the claim.
    const row = claimed ?? (await rowOf(userId));
    let ready: LabbyAccess | null = null;
    try {
      ready = usable(row, refused);
      if (!ready && claimed) ready = await renewed(userId, claimed);
    } finally {
      if (claimed) {
        await db
          .update(labbyConnection)
          .set({ renewingUntil: null })
          .where(eq(labbyConnection.userId, userId));
      }
    }
    if (ready) return ready;
    if (!claimed) await Bun.sleep(RENEWAL_POLL_MS);
  }
}

// Renews the grant and stores it. Null when the row holds another one by then.
async function renewed(userId: string, row: Row): Promise<LabbyAccess | null> {
  const before = secretOf(row).grant!;
  let next: LabbyGrant | null = null;
  try {
    next = await refreshGrant(row.url, before);
  } catch (error) {
    if (!(error instanceof SignInEndedError)) throw error;
  }
  const stored = await db.transaction(async (tx) => {
    const [now] = await tx
      .select()
      .from(labbyConnection)
      .where(eq(labbyConnection.userId, userId))
      .for('update');
    const secret = now ? secretOf(now) : {};
    // The person signed in anew or disconnected meanwhile.
    if (secret.grant?.accessToken !== before.accessToken) return false;
    await tx
      .update(labbyConnection)
      .set(
        next
          ? { ...sealed({ ...secret, grant: next }), lastError: null }
          : { lastError: 'Your sign-in to Labby ended' },
      )
      .where(eq(labbyConnection.userId, userId));
    return true;
  });
  if (stored && next) return { url: row.url, token: next.accessToken, signIn: signInOf(row)! };
  if (next) await revokeGrant(next);
  return null;
}
