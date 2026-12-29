import { useTranslations } from 'next-intl';
import { Textarea } from '@/components/ui/textarea';
import { useHotkeyMatch } from '@/context/useHotkeys';
import type { LabbySessionView, LabbyWait } from '@/lib/api/endpoints/labby';
import { useStopLabbySession } from '@/services/labby.service';
import { useComposer } from '../hooks/useComposer';
import SessionSendButton from './SessionSendButton';
import SessionStopButton from './SessionStopButton';

// The message box. While the agent asks something, what is written answers it: an own answer to a
// question, or what to do in place of a step, which refuses the step.
export default function SessionComposer({
  sessionId,
  agent,
  state,
  wait,
  drafts,
}: {
  sessionId: number;
  agent: string;
  // Null while the session is out of reach.
  state: LabbySessionView['state'] | null;
  wait: LabbyWait | null;
  drafts: Map<string, string>;
}) {
  const t = useTranslations('labby.composer');
  const matchesHotkey = useHotkeyMatch();
  const stop = useStopLabbySession(sessionId);
  const open = state !== null && state !== 'starting' && state !== 'failed';
  const running = state === 'working' || state === 'waiting';
  const { text, write, submit, use, canSend, turned } = useComposer(sessionId, wait, open, drafts);

  let placeholder = t('goOn');
  if (!open) placeholder = t('wait');
  else if (use === 'refuse') placeholder = t('instead', { agent });
  else if (use === 'answer') placeholder = t('answer');
  else if (running) placeholder = t('working', { agent });

  return (
    <form
      className="shrink-0 rounded-2xl border bg-card focus-within:border-ring"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        // This one cancels what an input method is composing.
        if (!running || e.nativeEvent.isComposing) return;
        if (!matchesHotkey(e.nativeEvent, 'chat.stop')) return;
        e.preventDefault();
        if (!e.repeat && !stop.isPending) stop.mutate();
      }}
    >
      <Textarea
        dir={text ? 'auto' : undefined}
        rows={1}
        aria-label={t('label', { agent })}
        placeholder={placeholder}
        disabled={!open}
        className="max-h-36 min-h-10 resize-none border-0 bg-transparent px-3.5 pt-2.5 pb-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
        value={text}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (!e.repeat) void submit();
        }}
      />
      <div className="flex items-center justify-end gap-2 px-2 pb-2">
        {turned ? (
          <span role="status" className="text-xs text-warning">
            {t('changed', { agent })}
          </span>
        ) : (
          open && (
            <span className="text-xs text-subtle-foreground max-md:hidden">
              {t(running && !text ? 'escToStop' : 'enterToSend')}
            </span>
          )
        )}
        {(canSend || !running) && (
          <SessionSendButton refuses={use === 'refuse'} disabled={!canSend} />
        )}
        {running && (
          <SessionStopButton
            agent={agent}
            quiet={canSend}
            disabled={stop.isPending}
            onStop={() => stop.mutate()}
          />
        )}
      </div>
    </form>
  );
}
