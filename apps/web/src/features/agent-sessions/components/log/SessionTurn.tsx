import { CircleStop } from 'lucide-react';
import { useTranslations } from 'next-intl';
import AgentChatToolDisclosure from '@/components/common/agent-chat/AgentChatToolDisclosure';
import Markdown from '@/components/common/Markdown';
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker';
import { MessageScrollerItem } from '@/components/ui/message-scroller';
import type { LabbyTurn } from '@/lib/api/endpoints/labby';
import { turnBlocks } from '../../utils/turnBlocks';
import SessionMessage from './SessionMessage';
import SessionSteps from './SessionSteps';

// What was asked and all that the agent said and did about it.
export default function SessionTurn({ turn, agent }: { turn: LabbyTurn; agent: string }) {
  const t = useTranslations('labby.log');
  const blocks = turnBlocks(turn.parts);
  const working = turn.state === 'working';
  const last = turn.parts.at(-1);
  // A step at work says itself what goes on.
  const quiet = working && !(last?.kind === 'tool' && last.state === 'working');

  return (
    <MessageScrollerItem messageId={turn.id} scrollAnchor className="flex flex-col gap-4 text-sm">
      {turn.text && <SessionMessage text={turn.text} />}
      {blocks.map((block, index) => {
        if (block.kind === 'steps') return <SessionSteps key={index} steps={block.steps} />;
        if (block.kind === 'text') {
          return (
            <Markdown
              key={index}
              agentBlocks={false}
              inert
              complete={!working || index < blocks.length - 1}
            >
              {block.text}
            </Markdown>
          );
        }
        if (block.kind === 'thinking') {
          return (
            <AgentChatToolDisclosure key={index} label={t('thinking')} code={false}>
              <p dir="auto" className="pb-2 whitespace-pre-wrap text-muted-foreground">
                {block.text}
              </p>
            </AgentChatToolDisclosure>
          );
        }
        return (
          <p
            key={index}
            dir="auto"
            className={
              block.kind === 'error'
                ? 'wrap-break-word whitespace-pre-wrap text-destructive'
                : 'wrap-break-word whitespace-pre-wrap text-muted-foreground'
            }
          >
            {block.text}
          </p>
        );
      })}
      {quiet && (
        <Marker role="status">
          <MarkerContent className="shimmer">{t('working', { agent })}</MarkerContent>
        </Marker>
      )}
      {turn.state === 'stopped' && (
        <Marker>
          <MarkerIcon>
            <CircleStop />
          </MarkerIcon>
          <MarkerContent>{t('stopped')}</MarkerContent>
        </Marker>
      )}
    </MessageScrollerItem>
  );
}
