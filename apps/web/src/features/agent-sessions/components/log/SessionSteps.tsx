import { useTranslations } from 'next-intl';
import AgentChatToolDisclosure from '@/components/common/agent-chat/AgentChatToolDisclosure';
import type { LabbyStep } from '../../utils/turnBlocks';
import SessionStep from './SessionStep';

// More of them in a row are folded, so they do not push the answer out of view.
const SHOWN = 4;

// The steps the agent took one after the other. The ones that are not done yet stay in view.
export default function SessionSteps({ steps }: { steps: LabbyStep[] }) {
  const t = useTranslations('labby.log');
  const isOver = ({ state }: LabbyStep) => state !== 'working' && state !== 'waiting';
  const firstOpen = steps.findIndex((step) => !isOver(step));
  const over = firstOpen === -1 ? steps.length : firstOpen;
  const folded = over > SHOWN ? over : 0;
  return (
    <div className="flex flex-col">
      {folded > 0 && (
        <AgentChatToolDisclosure label={t('steps', { count: folded })} withIcon>
          {steps.slice(0, folded).map((step) => (
            <SessionStep key={step.id} step={step} />
          ))}
        </AgentChatToolDisclosure>
      )}
      {steps.slice(folded).map((step) => (
        <SessionStep key={step.id} step={step} />
      ))}
    </div>
  );
}
