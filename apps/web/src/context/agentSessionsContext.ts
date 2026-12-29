import { createContext, useContext, useEffect } from 'react';
import type { LabbyPurpose } from '@/lib/api/endpoints/labby';

// The agent sessions of the person's Labby, which the Shell shows beside an issue, in a window
// of their own or behind the round button.

export interface SessionIssue {
  id: number;
  identifier: string;
  // The issue's page.
  path: string;
  // Whether the person may start an agent on it.
  canStart: boolean;
}

export interface SessionTarget {
  issue: SessionIssue;
  // Null for one that is about to be started.
  sessionId: number | null;
  // What that one is for, when not the issue's own work.
  purpose?: LabbyPurpose;
}

export interface AgentSessions {
  // The issue on the screen.
  issue: SessionIssue | null;
  // What is open, for the row that stands for it.
  shown: SessionTarget | null;
  open: (target: SessionTarget) => void;
  // Says that a screen shows the issue, until the call it returns.
  showIssue: (issue: SessionIssue) => () => void;
}

// Null without a Labby, and outside the Shell.
export const AgentSessionsCtx = createContext<AgentSessions | null>(null);

export const useAgentSessions = () => useContext(AgentSessionsCtx);

// Tells the Shell which issue the screen shows, so its session can stand beside it.
export function useSessionIssue({ id, identifier, path, canStart }: SessionIssue): void {
  const showIssue = useAgentSessions()?.showIssue;
  useEffect(
    () => showIssue?.({ id, identifier, path, canStart }),
    [showIssue, id, identifier, path, canStart],
  );
}
