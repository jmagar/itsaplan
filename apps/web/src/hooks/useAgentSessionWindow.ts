'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { morph } from '@/utils/morph';
import type { AgentSessions, SessionIssue, SessionTarget } from '@/context/agentSessionsContext';

const FLOATING_KEY = 'agentSession:floating';
const WIDTH = { initial: 460, min: 360, max: 760 };
// Beside the session the page keeps this much of a screen that shows both, which is one from
// 1100 px on.
const PAGE_WIDTH = 480;
const WIDEST_BELOW = 1100 - PAGE_WIDTH;

// Where the session stands: beside its issue, in a window over any page, or nowhere, which
// leaves the round button.
export type SessionPlace = 'beside' | 'window' | null;

export type AgentSessionWindow = ReturnType<typeof useAgentSessionWindow>;

export function useAgentSessionWindow() {
  const router = useRouter();
  const [target, setTarget] = useState<SessionTarget | null>(null);
  const [open, setOpen] = useState(false);
  const [floating, setFloating] = useState(false);
  // Opened from a page that does not show its issue, where it cannot stand beside it.
  const [away, setAway] = useState(false);
  // On its way back beside its issue, whose page has yet to show it.
  const [docking, setDocking] = useState(false);
  // An issue opened over another one's page comes last, and is the one that is seen.
  const [issues, setIssues] = useState<SessionIssue[]>([]);
  const { width, setWidth } = usePersistedWidth(
    'agentSession:width',
    WIDTH.initial,
    WIDTH.min,
    WIDTH.max,
  );
  // What is typed and not sent yet, by session, so that closing one loses nothing.
  const drafts = useRef(new Map<string, string>()).current;
  // Where a press just moved the session, for the focus to follow it.
  const moved = useRef<'in' | 'out' | null>(null);

  useEffect(() => {
    try {
      setFloating(localStorage.getItem(FLOATING_KEY) === 'on');
    } catch {
      // Storage unavailable (private mode): it stands beside the issue.
    }
  }, []);

  const float = useCallback((on: boolean) => {
    setFloating(on);
    try {
      localStorage.setItem(FLOATING_KEY, on ? 'on' : 'off');
    } catch {
      // Storage unavailable (private mode / quota); it still moves.
    }
  }, []);

  const issue = issues.at(-1) ?? null;
  const beside = target !== null && issue?.id === target.issue.id;
  let place: SessionPlace = null;
  if (open && target) {
    if (floating || (away && !beside)) place = 'window';
    else if (beside) place = 'beside';
  }
  const shown = place ? target : null;

  useEffect(() => {
    if (!docking || !beside) return;
    morph(() => {
      setDocking(false);
      setAway(false);
    });
  }, [docking, beside]);

  const shownIssueId = issue?.id;
  const show = useCallback(
    (next: SessionTarget) =>
      morph(() => {
        setTarget(next);
        setOpen(true);
        setAway(next.issue.id !== shownIssueId);
        setDocking(false);
        moved.current = 'in';
      }),
    [shownIssueId],
  );

  const showIssue = useCallback((next: SessionIssue) => {
    setIssues((now) => [...now, next]);
    return () => setIssues((now) => now.filter((each) => each !== next));
  }, []);

  const context = useMemo<AgentSessions>(
    () => ({ issue, shown, open: show, showIssue }),
    [issue, shown, show, showIssue],
  );

  // A started session takes the place of the form it was started with, if that is still there.
  const latest = useRef(target);
  latest.current = target;
  const started = useCallback((on: SessionIssue, sessionId: number) => {
    const form = latest.current;
    if (form?.sessionId !== null || form.issue.id !== on.id) return;
    setTarget({ issue: form.issue, sessionId });
    moved.current = 'in';
  }, []);

  return {
    context,
    target,
    // The issue on the screen.
    issue,
    place,
    width: `min(${width}px, max(${WIDEST_BELOW}px, 100vw - ${PAGE_WIDTH}px))`,
    widen: (by: number) =>
      setWidth(Math.min(width, Math.max(WIDEST_BELOW, window.innerWidth - PAGE_WIDTH)) + by),
    drafts,
    moved,
    open: show,
    started,
    close: () =>
      morph(() => {
        setOpen(false);
        moved.current = 'out';
      }),
    popOut: () => morph(() => float(true)),
    dock: () => {
      if (!target || beside) {
        morph(() => {
          float(false);
          setAway(false);
        });
        return;
      }
      float(false);
      // It stays a window until the issue is there, so it keeps its connection.
      setAway(true);
      setDocking(true);
      router.push(target.issue.path);
    },
  };
}
