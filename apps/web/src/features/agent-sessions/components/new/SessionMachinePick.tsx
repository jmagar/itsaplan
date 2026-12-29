import { useTranslations } from 'next-intl';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import SessionPick from './SessionPick';

export default function SessionMachinePick({
  machines,
  value,
  onChange,
}: {
  machines: LabbyMachine[];
  value: string;
  onChange: (machine: string) => void;
}) {
  const t = useTranslations('labby.new');
  const label = machines.find(({ name }) => name === value)?.label ?? value;
  return (
    <SessionPick label={t('machine')} value={label}>
      {machines.map((machine) => (
        <DropdownMenuItem
          key={machine.name}
          disabled={!machine.connected}
          onSelect={() => onChange(machine.name)}
        >
          <span className="min-w-0 flex-1 truncate">{machine.label}</span>
          <span className="text-xs text-muted-foreground">
            {t(machine.connected ? 'online' : 'offline')}
          </span>
        </DropdownMenuItem>
      ))}
    </SessionPick>
  );
}
