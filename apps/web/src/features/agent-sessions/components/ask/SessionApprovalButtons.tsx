import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { LabbyApprovalWait } from '@/lib/api/endpoints/labby';
import { useDecideLabbyStep } from '@/services/labby.service';
import { useSettled } from '../../hooks/useSettled';
import { visibleText } from '../../utils/visibleText';

// Yes and no to a step. The agent may offer choices of its own, such as allowing the like from
// now on.
export default function SessionApprovalButtons({
  sessionId,
  wait,
  canAllow,
}: {
  sessionId: number;
  wait: LabbyApprovalWait;
  canAllow: boolean;
}) {
  const t = useTranslations('labby.ask');
  const settled = useSettled();
  const decide = useDecideLabbyStep(sessionId);
  // Until the answer shows in the session, the buttons are done.
  const busy = decide.isPending || decide.isSuccess;

  const offered = (kind: 'approve' | 'deny', plain: string) => {
    const own = wait.options.filter((option) => option.kind === kind);
    return own.length > 0 ? own : [{ id: undefined, label: plain }];
  };
  const answer = (approved: boolean, optionId?: string) => {
    if (settled()) decide.mutate({ wait, approved, ...(optionId ? { optionId } : {}) });
  };

  return (
    <>
      {offered('approve', t('allow')).map(({ id, label }, index) => (
        <Button
          key={id ?? 'allow'}
          size="sm"
          variant={index === 0 ? 'default' : 'outline'}
          disabled={busy || !canAllow}
          onClick={() => answer(true, id)}
        >
          {visibleText(label)}
        </Button>
      ))}
      {offered('deny', t('refuse')).map(({ id, label }, index) => (
        <Button
          key={id ?? 'refuse'}
          size="sm"
          variant="ghost"
          className={index === 0 ? 'ms-auto' : undefined}
          disabled={busy}
          onClick={() => answer(false, id)}
        >
          {visibleText(label)}
        </Button>
      ))}
    </>
  );
}
