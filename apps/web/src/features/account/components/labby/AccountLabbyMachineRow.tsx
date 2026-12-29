import { Monitor, Moon, Radio, Server } from 'lucide-react';
import { useTranslations } from 'next-intl';
import SessionMark from '@/components/common/agent-sessions/SessionMark';
import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import { useLabbyMachine } from '../../hooks/useLabbyMachine';

export default function AccountLabbyMachineRow({ machine }: { machine: LabbyMachine }) {
  const t = useTranslations('labby.new');
  const { agents, online } = useLabbyMachine(machine);
  return (
    <li className="grid items-center py-1.5">
      <div className="flex min-h-18 min-w-0 items-center gap-3 rounded-[15px] border bg-card px-3 py-2.5 text-sm shadow-[var(--tile-shadow)]">
        <SessionMark
          icon={machine.name === '' ? Server : Monitor}
          className="size-10 rounded-[12px]"
        />
        <div className="min-w-0 flex-1">
          <bdi className="block truncate font-semibold">{machine.label}</bdi>
          <p className="text-[13px] text-muted-foreground">
            {agents.map((agent) => agent.name).join(', ')}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground">
          {online ? (
            <Radio aria-hidden className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Moon aria-hidden className="size-3.5" />
          )}
          {t(online ? 'online' : 'offline')}
        </span>
      </div>
    </li>
  );
}
