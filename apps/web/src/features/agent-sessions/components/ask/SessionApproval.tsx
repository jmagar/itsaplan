import type { ReactNode } from 'react';
import { ShieldQuestion } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { LabbyApprovalWait } from '@/lib/api/endpoints/labby';
import { readableInput } from '../../utils/turnBlocks';
import { visibleText } from '../../utils/visibleText';
import SessionNotice from '../SessionNotice';
import SessionApprovalButtons from './SessionApprovalButtons';

// Where the session runs.
export interface StepPlace {
  // Null until it is known, and then the step cannot be allowed.
  machine: string | null;
  folder: string | null;
  // Looks again, when that came to nothing.
  onRetry: (() => void) | null;
}

// A step the agent takes only with the person's word: what it is, where it runs, and all it was
// given.
export default function SessionApproval({
  sessionId,
  wait,
  agent,
  place: { machine, folder, onRetry },
  children,
}: {
  sessionId: number;
  wait: LabbyApprovalWait;
  agent: string;
  place: StepPlace;
  children: ReactNode;
}) {
  const t = useTranslations('labby.ask');
  const tFailed = useTranslations('common.loadFailed');

  let where = t('whereUnknown');
  if (machine) where = folder ? t('where', { machine, folder }) : t('whereMachine', { machine });

  return (
    <SessionNotice
      icon={ShieldQuestion}
      tone="ask"
      title={
        <>
          {visibleText(wait.title)}
          {wait.name !== wait.title && (
            <>
              {' '}
              <code className="ms-1 text-xs font-normal text-muted-foreground">
                {visibleText(wait.name)}
              </code>
            </>
          )}
        </>
      }
      text={
        <>
          {t(wait.forResult ? 'forResult' : 'wants', { agent })}. {where}
        </>
      }
      actions={
        <>
          <SessionApprovalButtons sessionId={sessionId} wait={wait} canAllow={machine !== null} />
          {children}
        </>
      }
    >
      {machine === null && onRetry && (
        <Button size="sm" variant="outline" className="mt-2" onClick={onRetry}>
          {tFailed('retry')}
        </Button>
      )}
      {wait.input ? (
        <pre
          dir="ltr"
          className="mt-2.5 max-h-56 overflow-auto rounded-[10px] border border-divider bg-muted px-3 py-2.5 text-xs wrap-break-word whitespace-pre-wrap"
        >
          {visibleText(readableInput(wait.input))}
        </pre>
      ) : (
        <p className="mt-1.5 text-warning">{t('noInput', { agent })}</p>
      )}
    </SessionNotice>
  );
}
