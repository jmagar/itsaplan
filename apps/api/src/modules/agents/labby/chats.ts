import { db, labbySession } from '@repo/db';
import { eq } from 'drizzle-orm';
import { projectUrl } from '#modules/teams/ref';
import type { ProjectRow } from '#modules/projects/service';
import type { LabbyAgentConfig } from '../runner/service';
import { HostError, outOfReach } from './host';
import { withHost } from './hosts';
import { addSessionRow } from './sessions';
import { followForList, noteShown } from './standing';
import { firstMessage } from './task';

// A chat with an agent of the person's Labby that is on no issue. It makes no agent of a team and
// no run: the person talks to the agent, as they would in Labby itself.

export type ChatSubject = { issueId: number } | { project: ProjectRow };

async function opening(text: string, about: ChatSubject | null): Promise<string> {
  if (!about) return text;
  if ('issueId' in about) {
    return firstMessage({ prompt: text, issueId: about.issueId, note: null });
  }
  const { name, key, workspaceSlug, teamRef } = about.project;
  const url = projectUrl(`${workspaceSlug}/${teamRef}`, key);
  return `${text}\n\nThis is about the project ${name} (${key}) in It's a Plan: ${url}`;
}

export async function startChat(
  ownerUserId: string,
  { text, about, ...start }: LabbyAgentConfig & { text: string; about: ChatSubject | null },
): Promise<{ id: number }> {
  const message = await opening(text, about);
  // Until the agent names it.
  const title = text.trim().split('\n', 1)[0]!.slice(0, 120);
  const row = await addSessionRow({ ...start, ownerUserId, title });
  let sent = false;
  try {
    await withHost(ownerUserId, start.machine, async (host) => {
      if (!host.agents().some(({ provider }) => provider === start.provider)) {
        throw new HostError('refused', 'This machine does not have that agent');
      }
      const { uri, provider } = row;
      await host.createSession({ uri, provider, folder: start.folder, config: start.config });
      const live = await host.session(uri);
      await live.ready();
      sent = true;
      await live.send(message, crypto.randomUUID());
      await noteShown(row.id, live.view());
    });
  } catch (error) {
    // One that may have got the message stays on the list: the agent may be at work on it.
    if (!sent || !outOfReach(error)) {
      await db.delete(labbySession).where(eq(labbySession.id, row.id));
    }
    throw error;
  }
  void followForList(row);
  return { id: row.id };
}
