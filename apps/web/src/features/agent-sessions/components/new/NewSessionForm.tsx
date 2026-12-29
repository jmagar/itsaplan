import { Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type {
  IssueLabbySessions,
  LabbyMachine,
  LabbySessionStart,
} from '@/lib/api/endpoints/labby';
import { useNewSession, type SessionBegin } from '../../hooks/useNewSession';
import SessionStartPicks from './SessionStartPicks';

// What the agent should do, and which one does it where.
export default function NewSessionForm({
  issueId,
  begin,
  words,
  first,
  machines,
  folders,
  drafts,
  onStarted,
}: {
  // Null for a chat, which is on no issue.
  issueId: number | null;
  begin: SessionBegin;
  words: { label: string; placeholder: string; submit: string };
  // What is picked at first.
  first: LabbySessionStart;
  machines: LabbyMachine[];
  folders: IssueLabbySessions['folders'];
  drafts: Map<string, string>;
  onStarted: (sessionId: number) => void;
}) {
  const t = useTranslations('labby.new');
  const tFailed = useTranslations('common.loadFailed');
  const session = useNewSession(issueId, begin, first, drafts, onStarted);
  const { note, agents, error, onRetry } = session;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void session.start();
      }}
    >
      <Textarea
        dir={note ? 'auto' : undefined}
        aria-label={words.label}
        placeholder={words.placeholder}
        className="max-h-60 min-h-18 resize-none rounded-xl bg-card"
        value={note}
        onChange={(e) => session.setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void session.start();
        }}
      />
      <SessionStartPicks
        picked={session.picked}
        agent={session.agent}
        agents={agents ?? []}
        machines={machines}
        folders={folders}
        settings={session.settings ?? []}
        onPick={session.pick}
      />
      {agents?.length === 0 && <p className="mt-3 text-sm text-destructive">{t('noAgents')}</p>}
      {error && (
        <div role="alert" className="mt-3 flex items-center gap-2 text-sm text-destructive">
          <p className="min-w-0 wrap-break-word">{error.message}</p>
          {onRetry && (
            <Button type="button" size="sm" variant="ghost" onClick={onRetry}>
              {tFailed('retry')}
            </Button>
          )}
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <Button type="submit" size="sm" disabled={!session.ready}>
          <Play />
          {words.submit}
        </Button>
      </div>
    </form>
  );
}
