import { useState } from 'react';
import { ArrowLeftRight, MonitorUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { SessionTarget } from '@/context/agentSessionsContext';
import { useOwnLabbySessionsQuery } from '@/services/labby.service';
import { buttonSessions } from '../utils/buttonSessions';
import SessionIconButton from './SessionIconButton';
import SessionMenuItem from './SessionMenuItem';
import SessionMoveDialog from './SessionMoveDialog';

// Goes from the open session to another one, on whatever issue and machine it is, or takes the
// open one to another machine.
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
  const [moving, setMoving] = useState(false);
  const current = own.find(({ id }) => id === sessionId);
  if (!current && others.length === 0) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SessionIconButton label={t('window.switch')} icon={ArrowLeftRight} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="session-menu w-80 max-w-[90vw]">
          {others.length > 0 && <DropdownMenuLabel>{t('window.switch')}</DropdownMenuLabel>}
          {others.map((session) => (
            <SessionMenuItem key={session.id} session={session} onOpen={onOpen} />
          ))}
          {current && others.length > 0 && <DropdownMenuSeparator />}
          {current && (
            <DropdownMenuItem onSelect={() => setMoving(true)}>
              <MonitorUp />
              {t('move.open')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {moving && current && (
        <SessionMoveDialog
          session={current}
          issueId={current.issue.id}
          onClose={() => setMoving(false)}
        />
      )}
    </>
  );
}
