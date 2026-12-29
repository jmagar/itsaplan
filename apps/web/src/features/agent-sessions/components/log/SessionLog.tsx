import { useTranslations } from 'next-intl';
import { Marker, MarkerContent } from '@/components/ui/marker';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import InitialScrollToEnd from '@/components/common/agent-chat/InitialScrollToEnd';
import type { LiveLabbySession } from '@/utils/labbySession';
import SessionMessage from './SessionMessage';
import SessionTurn from './SessionTurn';

// The conversation, which keeps to its end while the agent writes.
export default function SessionLog({
  live: { session, offline },
  agent,
  starting,
}: {
  live: LiveLabbySession;
  agent: string;
  starting: boolean;
}) {
  const t = useTranslations('labby.log');
  const turns = session?.turns ?? [];
  let status: string | null = null;
  if (starting) status = t('starting', { agent });
  else if (session?.historyUnread) status = t('earlier');
  else if (!session && !offline) status = t('connecting');

  return (
    <MessageScrollerProvider>
      <div className="min-h-0 flex-1 overflow-hidden">
        <MessageScroller>
          <InitialScrollToEnd hasMessages={turns.length > 0} />
          <MessageScrollerViewport aria-label={t('messages')} className="session-log">
            <MessageScrollerContent
              aria-busy={session?.state === 'working'}
              className="mx-auto w-full max-w-3xl gap-5 p-4 pb-8"
            >
              {turns.map((turn) => (
                <SessionTurn key={turn.id} turn={turn} agent={agent} />
              ))}
              {(session?.pending ?? []).map((text, index) => (
                <MessageScrollerItem key={`pending-${index}`} messageId={`pending-${index}`}>
                  <SessionMessage text={text} pending />
                </MessageScrollerItem>
              ))}
              {status && (
                <Marker role="status">
                  <MarkerContent className="shimmer">{status}</MarkerContent>
                </Marker>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton className="max-md:size-11" />
        </MessageScroller>
      </div>
    </MessageScrollerProvider>
  );
}
