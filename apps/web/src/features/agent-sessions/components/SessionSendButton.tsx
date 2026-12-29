import { ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function SessionSendButton({
  refuses,
  disabled,
}: {
  // Says so where the message also refuses the step that waits.
  refuses: boolean;
  disabled: boolean;
}) {
  const t = useTranslations('labby.composer');
  if (refuses) {
    return (
      <Button type="submit" size="sm" disabled={disabled}>
        {t('refuseAndSend')}
      </Button>
    );
  }
  return (
    <Button
      type="submit"
      size="icon-sm"
      variant={disabled ? 'secondary' : 'default'}
      className="rounded-full max-md:size-11"
      aria-label={t('send')}
      title={t('send')}
      disabled={disabled}
    >
      <ArrowUp />
    </Button>
  );
}
