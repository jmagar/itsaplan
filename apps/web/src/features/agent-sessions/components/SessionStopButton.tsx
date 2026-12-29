import { Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function SessionStopButton({
  agent,
  quiet,
  disabled,
  onStop,
}: {
  agent: string;
  // Beside a message that can be sent.
  quiet: boolean;
  disabled: boolean;
  onStop: () => void;
}) {
  const label = useTranslations('labby.composer')('stop', { agent });
  return (
    <Button
      type="button"
      size="icon-sm"
      variant={quiet ? 'secondary' : 'default'}
      className="rounded-full max-md:size-11"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onStop}
    >
      <Square className="fill-current" />
    </Button>
  );
}
