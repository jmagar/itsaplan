import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ChatSide } from '@/hooks/useChatSide';

const SIDES: ChatSide[] = ['labby', 'project'];

export default function ChatSideSwitch({
  side,
  onChange,
}: {
  side: ChatSide;
  onChange: (side: ChatSide) => void;
}) {
  const t = useTranslations('labby.chats.sides');
  return (
    <div
      role="group"
      aria-label={t('label')}
      className="flex shrink-0 gap-1 border-b border-divider bg-rail px-3 py-1.5"
    >
      {SIDES.map((each) => (
        <Button
          key={each}
          size="sm"
          variant={each === side ? 'secondary' : 'ghost'}
          aria-pressed={each === side}
          className="h-7 max-md:h-11"
          onClick={() => onChange(each)}
        >
          {t(each)}
        </Button>
      ))}
    </div>
  );
}
