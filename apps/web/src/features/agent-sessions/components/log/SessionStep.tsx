import { Check, CircleHelp, Loader2, X, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import AgentChatToolBlock from '@/components/common/agent-chat/AgentChatToolBlock';
import AgentChatToolDisclosure from '@/components/common/agent-chat/AgentChatToolDisclosure';
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker';
import type { LabbyToolState } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';
import { readableInput, type LabbyStep } from '../../utils/turnBlocks';

const ICONS: Record<LabbyToolState, [LucideIcon, string]> = {
  working: [Loader2, 'animate-spin'],
  waiting: [CircleHelp, 'text-warning'],
  done: [Check, ''],
  failed: [X, 'text-destructive'],
  refused: [X, ''],
};

// One step of the agent, opening to what it was given and what came out.
export default function SessionStep({ step }: { step: LabbyStep }) {
  const t = useTranslations('labby.log');
  const [Icon, look] = ICONS[step.state];
  const label = step.state === 'refused' ? t('refused', { step: step.title }) : step.title;
  if (!step.input && !step.output) {
    return (
      <Marker className="min-h-8 px-3">
        <MarkerIcon className="size-3.5">
          <Icon className={cn('size-3.5', look)} />
        </MarkerIcon>
        <MarkerContent className={step.state === 'working' ? 'shimmer' : undefined}>
          {label}
        </MarkerContent>
      </Marker>
    );
  }
  return (
    <div className="session-step flex min-w-0 items-start gap-2 rounded-[11px] border border-divider bg-card/70 px-3">
      <Icon
        aria-hidden
        className={cn('mt-3 size-3.5 shrink-0 text-muted-foreground max-md:mt-3.75', look)}
      />
      <div className="min-w-0 flex-1">
        <AgentChatToolDisclosure label={label} code={false}>
          <div className="flex flex-col gap-2 pt-1 pb-2">
            {step.input && (
              <AgentChatToolBlock label={t('input')} text={readableInput(step.input)} />
            )}
            {step.output && <AgentChatToolBlock label={t('output')} text={step.output} />}
          </div>
        </AgentChatToolDisclosure>
      </div>
    </div>
  );
}
