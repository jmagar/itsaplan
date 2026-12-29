import { useTranslations } from 'next-intl';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import type {
  IssueLabbySessions,
  LabbyAgent,
  LabbyMachine,
  LabbySessionStart,
  LabbySetting,
} from '@/lib/api/endpoints/labby';
import SessionFolderPick from './SessionFolderPick';
import SessionMachinePick from './SessionMachinePick';
import SessionPick from './SessionPick';
import SessionSettings from './SessionSettings';

// Which agent a new session has, where it works and how it is set.
export default function SessionStartPicks({
  picked,
  agent,
  agents,
  machines,
  folders,
  settings,
  onPick,
}: {
  picked: LabbySessionStart;
  agent: LabbyAgent | null;
  agents: LabbyAgent[];
  machines: LabbyMachine[];
  folders: IssueLabbySessions['folders'];
  settings: LabbySetting[];
  onPick: (change: Partial<LabbySessionStart>) => void;
}) {
  const t = useTranslations('labby.new');
  const { machine, folder, config } = picked;
  return (
    <div className="mt-4 grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 text-sm">
      <SessionPick label={t('agent')} value={agent?.name ?? '…'}>
        {agents.map(({ provider, name }) => (
          <DropdownMenuItem key={provider} onSelect={() => onPick({ provider, config: {} })}>
            {name}
          </DropdownMenuItem>
        ))}
      </SessionPick>
      <SessionMachinePick
        machines={machines}
        value={machine}
        // A folder and an account of one machine mean nothing on another.
        onChange={(next) => onPick({ machine: next, folder: null, config: {} })}
      />
      <SessionFolderPick
        key={machine}
        used={folders.filter((each) => each.machine === machine).map((each) => each.folder)}
        value={folder}
        unset={t('folderDefault')}
        onChange={(next) => onPick({ folder: next })}
      />
      <SessionSettings
        settings={settings}
        config={config}
        onChange={(next) => onPick({ config: next })}
      />
    </div>
  );
}
