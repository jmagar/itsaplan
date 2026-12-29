import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export interface ChatProject {
  // As the api takes it.
  ref: string;
  name: string;
}

// What the agent is told the chat is about, which the person can take off.
export default function ChatSubject({ name, onRemove }: { name: string; onRemove: () => void }) {
  const t = useTranslations('labby.chats');
  return (
    <span className="mb-2 inline-flex max-w-full items-center gap-1 rounded-lg border border-divider bg-card py-0.5 ps-2.5 pe-0.5 text-xs text-muted-foreground">
      <span className="truncate">{t('about', { name })}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 max-md:size-11"
        aria-label={t('withoutSubject', { name })}
        title={t('withoutSubject', { name })}
        onClick={onRemove}
      >
        <X className="size-3.5" />
      </Button>
    </span>
  );
}
