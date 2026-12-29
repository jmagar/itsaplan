'use client';

import type { AgentSessionWindow } from '@/hooks/useAgentSessionWindow';
import NewSession from './components/new/NewSession';
import SessionButton from './components/SessionButton';
import SessionScreen from './components/SessionScreen';
import SessionSwitch from './components/SessionSwitch';
import SessionWindow from './components/SessionWindow';
import SessionWindowControls from './components/SessionWindowControls';
import { useSessionFocus } from './hooks/useSessionFocus';

// The person's agent sessions over the pages of the Shell: the open one beside its issue or in
// a window, else the round button. The session keeps its place in the tree wherever it stands,
// so it moves without connecting again or losing what is typed.
export default function AgentSessionsLayer({
  sessions,
  buttonHidden,
  buttonOffset,
}: {
  sessions: AgentSessionWindow;
  // Something else covers the page.
  buttonHidden: boolean;
  // The width of a panel at the end edge, which the button stands beside.
  buttonOffset: number;
}) {
  const { target, place, drafts } = sessions;
  const { frame, button } = useSessionFocus(sessions);
  if (!target || !place) {
    if (buttonHidden) return null;
    return (
      <SessionButton
        ref={button}
        issue={sessions.issue}
        offset={buttonOffset}
        onOpen={sessions.open}
      />
    );
  }

  const { sessionId, purpose } = target;
  // The page knows the issue better than the list the session was opened from.
  const issue = sessions.issue?.id === target.issue.id ? sessions.issue : target.issue;
  const controls = (
    <>
      <SessionSwitch sessionId={sessionId} onOpen={sessions.open} />
      <SessionWindowControls
        place={place}
        onPopOut={sessions.popOut}
        onDock={sessions.dock}
        onClose={sessions.close}
      />
    </>
  );
  return (
    <SessionWindow ref={frame} place={place} width={sessions.width} onWiden={sessions.widen}>
      {sessionId === null ? (
        <NewSession
          key={`new-${issue.id}-${purpose}`}
          issue={issue}
          purpose={purpose}
          drafts={drafts}
          controls={controls}
          onStarted={(id) => sessions.started(issue, id)}
        />
      ) : (
        <SessionScreen
          key={sessionId}
          issue={issue}
          sessionId={sessionId}
          named={place === 'window'}
          drafts={drafts}
          controls={controls}
          onStartAgain={issue.canStart ? () => sessions.open({ issue, sessionId: null }) : null}
          onGone={sessions.close}
        />
      )}
    </SessionWindow>
  );
}
