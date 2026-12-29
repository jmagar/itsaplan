import * as labby from '@repo/labby';
import { forgetLabbyAgentKeys } from '#modules/agents/core/service';
import { closeHosts } from '#modules/agents/labby/hosts';

// What changes with a person's sign-in to their Labby beside the sign-in itself: the connections
// to its agent host, and the keys the sessions there comment with.

export async function completeConnection(
  userId: string,
  answer: Parameters<typeof labby.completeConnection>[1],
): Promise<labby.LabbyConnection> {
  const connection = await labby.completeConnection(userId, answer);
  await closeHosts(userId);
  return connection;
}

// The sessions themselves stay on that Labby.
export async function removeConnection(userId: string): Promise<void> {
  await labby.removeConnection(userId);
  await closeHosts(userId);
  await forgetLabbyAgentKeys(userId);
}
