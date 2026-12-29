import { useState } from 'react';
import { useTranslations } from 'next-intl';
import SessionRow from '@/components/common/agent-sessions/SessionRow';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useAgentSessions } from '@/context/agentSessionsContext';
import {
  useIssueLabbySessionsQuery,
  useLabbyConnectionQuery,
  useLabbyMachinesQuery,
  useStartLabbyChat,
} from '@/services/labby.service';
import { waitingFirst } from '@/utils/labbySession';
import { startingPoint } from '../../utils/newSession';
import NewSessionForm from '../new/NewSessionForm';
import SessionTrouble from '../SessionTrouble';
import ChatSubject, { type ChatProject } from './ChatSubject';

// The start of a new chat, and under it the chats there are.
export default function ChatsHome({
  project,
  drafts,
  onOpen,
}: {
  project: ChatProject | null;
  drafts: Map<string, string>;
  onOpen: (sessionId: number) => void;
}) {
  const t = useTranslations('labby.chats');
  const connection = useLabbyConnectionQuery().data;
  const signedOut = !!connection?.error;
  const machines = useLabbyMachinesQuery(!signedOut);
  const chats = useIssueLabbySessionsQuery(null);
  const begin = useStartLabbyChat();

  // The issue on the screen, else its project. Taken off, it stays off until another one is there.
  const issue = useAgentSessions()?.issue ?? null;
  const subject = issue?.identifier ?? project?.name ?? null;
  const [removed, setRemoved] = useState<string | null>(null);
  const about = subject !== removed ? subject : null;
  const told = () => {
    if (!about) return null;
    return issue ? { issueId: issue.id } : { projectKey: project!.ref };
  };

  if (signedOut) return <SessionTrouble kind="signedOut" />;
  if (machines.isError || chats.isError) {
    return (
      <LoadFailed
        onRetry={() => {
          void machines.refetch();
          void chats.refetch();
        }}
      />
    );
  }
  const sessions = chats.data?.sessions ?? [];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl p-4">
        <h3 className="text-xl font-semibold tracking-[-0.02em]">{t('heading')}</h3>
        <p className="mt-1 mb-4 text-sm text-pretty text-muted-foreground">{t('intro')}</p>
        {about && <ChatSubject name={about} onRemove={() => setRemoved(about)} />}
        {machines.data && chats.data ? (
          <NewSessionForm
            issueId={null}
            begin={{
              start: (picked, text) => begin.mutateAsync({ ...picked, text, about: told() }),
              error: begin.error,
              reset: begin.reset,
            }}
            words={{ label: t('message'), placeholder: t('placeholder'), submit: t('start') }}
            first={startingPoint(chats.data, machines.data)}
            machines={machines.data}
            folders={chats.data.folders}
            drafts={drafts}
            onStarted={onOpen}
          />
        ) : (
          <ListSkeleton rows={4} rowClassName="h-8" />
        )}
        {sessions.length > 0 && (
          <section className="mt-8">
            <h4 className="mb-2 text-sm font-semibold">{t('list')}</h4>
            <ul className="grid gap-1.5">
              {waitingFirst(sessions).map((session) => (
                <SessionRow
                  key={session.id}
                  issueId={null}
                  session={session}
                  labbyUrl={connection?.url ?? ''}
                  shown={false}
                  onOpen={() => onOpen(session.id)}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
