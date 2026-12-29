import { useState } from 'react';
import { toast } from 'sonner';
import type { LabbySessionStart } from '@/lib/api/endpoints/labby';
import {
  useIsStartingLabbySession,
  useLabbyAgentsQuery,
  useLabbySettingsQuery,
} from '@/services/labby.service';
import { knownConfig } from '../utils/newSession';
import { useDraft } from './useDraft';
import { useMounted } from './useMounted';

export interface SessionBegin {
  start: (picked: LabbySessionStart, text: string) => Promise<{ id: number }>;
  error: Error | null;
  reset: () => void;
}

// What the person picks for a new session, and its start: `begin` starts it with what they wrote. The start goes on when the
// form is closed meanwhile, and what follows it does too.
export function useNewSession(
  // Null for a chat, which is on no issue.
  issueId: number | null,
  begin: SessionBegin,
  first: LabbySessionStart,
  drafts: Map<string, string>,
  onStarted: (sessionId: number) => void,
) {
  const [picked, setPicked] = useState(first);
  const [note, setNote, clearNote] = useDraft(drafts, `new:${issueId}`);
  const mounted = useMounted();
  const starting = useIsStartingLabbySession(issueId);
  const agents = useLabbyAgentsQuery(picked.machine);
  // The agent of the last start may not be on this machine.
  const agent =
    agents.data?.find(({ provider }) => provider === picked.provider) ?? agents.data?.[0] ?? null;
  const settings = useLabbySettingsQuery(picked.machine, agent?.provider ?? null);
  const unread = [agents, settings].find(({ isError }) => isError);
  const { machine, folder } = picked;
  // An issue says what to do. A chat has only what the person writes.
  const said = issueId !== null || note.trim() !== '';
  const ready =
    said && !!agent && !!settings.data && (folder === null || folder.startsWith('/')) && !starting;

  function pick(change: Partial<LabbySessionStart>) {
    begin.reset();
    setPicked((now) => ({ ...now, ...change }));
  }

  async function start() {
    if (!agent || !settings.data || !ready) return;
    const text = note.trim();
    const config = knownConfig(picked.config, settings.data);
    try {
      const { id } = await begin.start({ provider: agent.provider, machine, folder, config }, text);
      clearNote(text);
      onStarted(id);
    } catch (error) {
      // The form says it itself while it is there.
      if (!mounted.current && error instanceof Error) toast.error(error.message);
    }
  }

  return {
    picked,
    pick,
    note,
    setNote,
    agent,
    agents: agents.data,
    settings: settings.data,
    ready,
    start,
    error: unread?.error ?? begin.error,
    onRetry: unread ? () => void unread.refetch() : null,
  };
}
