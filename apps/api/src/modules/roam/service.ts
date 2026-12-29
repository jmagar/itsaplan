import { eq, inArray, sql } from 'drizzle-orm';
import { callLabbyTools } from '@repo/labby';
import { db, labbyConnection, userRoamAccount } from '@repo/db';
import { HttpError, pgErrorCode } from '#shared/lib';
import { isAgentUser } from '#modules/agents/core/service';

// Roam (ro.am) notifications. A member's Roam account is the one the `roam` server of their own
// Labby is signed in to, so this instance holds no Roam key. What a member does goes out in Roam
// from their own bot, and what they answer there comes back as comments (./replies).

export interface RoamAccountDto {
  name: string | null;
  roamName: string | null;
  // Why their Labby no longer reaches Roam, until they sign in again.
  error: string | null;
}

export async function getRoamAccount(userId: string): Promise<RoamAccountDto | null> {
  const [row] = await db
    .select({
      name: userRoamAccount.name,
      roamName: userRoamAccount.roamName,
      error: labbyConnection.lastError,
    })
    .from(userRoamAccount)
    .innerJoin(labbyConnection, eq(labbyConnection.userId, userRoamAccount.userId))
    .where(eq(userRoamAccount.userId, userId));
  return row ?? null;
}

// Connects the member as the person the `roam` server of their Labby is signed in as.
export async function connectRoamAccount(userId: string): Promise<void> {
  const [outcome] = await callLabbyTools(userId, [{ tool: 'roam::token_info', params: {} }]);
  if (!outcome?.ok) {
    throw new HttpError(
      400,
      'Roam does not answer through your Labby. Add Roam there under the name "roam", then connect again',
    );
  }
  const { user: person, roam } = outcome.answer as {
    user?: { id?: string; name?: string };
    roam?: { id?: string; name?: string };
  };
  if (!person?.id || !roam?.id) {
    throw new HttpError(400, 'Roam did not say who your Labby is signed in as. Try again');
  }
  const account = {
    roamId: roam.id,
    roamUserId: person.id,
    name: person.name ?? null,
    roamName: roam.name ?? null,
  };
  try {
    await db
      .insert(userRoamAccount)
      .values({ userId, ...account })
      .onConflictDoUpdate({
        target: userRoamAccount.userId,
        set: { ...account, linkedAt: sql`now()` },
      });
  } catch (error) {
    if (pgErrorCode(error) !== '23505') throw error;
    throw new HttpError(409, 'This Roam account is already connected to another user');
  }
}

// How a message about an event reaches one recipient in Roam.
export interface RoamRoute {
  roamUserId: string;
  // The user whose Labby sends it.
  sender: string;
}

// What a person does goes out through that person's own connection and nobody else's, so without
// one it is not sent. What no person did, such as an agent's comment, goes out through the
// recipient's own. A recipient nothing reaches is absent.
export async function roamRoutesTo(
  actorUserId: string | null,
  userIds: string[],
): Promise<Map<string, RoamRoute>> {
  const accounts = await db
    .select()
    .from(userRoamAccount)
    .where(inArray(userRoamAccount.userId, actorUserId ? [...userIds, actorUserId] : userIds));
  const person = actorUserId && !(await isAgentUser(actorUserId)) ? actorUserId : null;
  const roamId = accounts.find((account) => account.userId === person)?.roamId;
  return new Map(
    accounts
      .filter((account) => userIds.includes(account.userId))
      .filter((account) => !person || account.roamId === roamId)
      .map(({ userId, roamUserId }) => [userId, { roamUserId, sender: person ?? userId }]),
  );
}
