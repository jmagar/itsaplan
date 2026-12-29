import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useSendLabbyMessage } from '@/services/labby.service';

// Has the agent go on after a turn that failed, once for each.
export default function SessionGoOn({ sessionId }: { sessionId: number }) {
  const t = useTranslations('labby.trouble');
  const send = useSendLabbyMessage(sessionId);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={send.isPending || send.isSuccess}
      onClick={() => send.mutate(t('goOnMessage'))}
    >
      {t('goOn')}
    </Button>
  );
}
