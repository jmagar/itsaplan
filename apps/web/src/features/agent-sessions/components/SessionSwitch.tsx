import { ArrowLeftRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { SessionTarget } from '@/context/agentSessionsContext';
import { useOwnLabbySessionsQuery } from '@/services/labby.service';
import { buttonSessions } from '../utils/buttonSessions';
import SessionIconButton from './SessionIconButton';
import SessionMenuItem from './SessionMenuItem';

// Goes from the open session to another one, on whatever issue and machine it is.
export default function SessionSwitch({
  sessionId,
  onOpen,
}: {
  sessionId: number | null;
  onOpen: (target: SessionTarget) => void;
}) {
  const t = useTranslations('labby');
  const own = useOwnLabbySessionsQuery().data ?? [];
  const others = buttonSessions(
    own.filter(({ id }) => id !== sessionId),
    null,
  );
  if (others.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SessionIconButton label={t('window.switch')} icon={ArrowLeftRight} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="session-menu w-80 max-w-[90vw]">
        <DropdownMenuLabel>{t('window.switch')}</DropdownMenuLabel>
        {others.map((session) => (
          <SessionMenuItem key={session.id} session={session} onOpen={onOpen} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
