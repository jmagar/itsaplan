import { useState } from 'react';
import { ArrowLeft, MonitorUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useIssueLabbySessionsQuery } from '@/services/labby.service';
import SessionIconButton from '../SessionIconButton';
import SessionMoveDialog from '../SessionMoveDialog';
import SessionScreen from '../SessionScreen';

export default function ChatScreen({
  sessionId,
  drafts,
  onBack,
}: {
  sessionId: number;
  drafts: Map<string, string>;
  onBack: () => void;
}) {
  const t = useTranslations('labby');
  const [moving, setMoving] = useState(false);
  const chats = useIssueLabbySessionsQuery(null).data?.sessions;
  const chat = chats?.find(({ id }) => id === sessionId);
  return (
    <>
      <SessionScreen
        issue={null}
        sessionId={sessionId}
        named={false}
        drafts={drafts}
        controls={
          <>
            {chat && (
              <SessionIconButton
                label={t('move.open')}
                icon={MonitorUp}
                onClick={() => setMoving(true)}
              />
            )}
            <SessionIconButton label={t('chats.back')} icon={ArrowLeft} onClick={onBack} />
          </>
        }
        onStartAgain={onBack}
        onGone={onBack}
      />
      {moving && chat && (
        <SessionMoveDialog session={chat} issueId={null} onClose={() => setMoving(false)} />
      )}
    </>
  );
}
