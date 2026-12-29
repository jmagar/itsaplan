import { useTranslations } from 'next-intl';
import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import AccountLabbyMachineRow from './AccountLabbyMachineRow';

const BLANKS = [0, 1, 2];

// The machines agents can be started on, or blank places while they are not known.
export default function AccountLabbyMachines({ machines }: { machines: LabbyMachine[] }) {
  const t = useTranslations('labby.connection');
  if (machines.length === 0) {
    return (
      <div aria-hidden className="hidden auto-rows-fr @2xl:grid">
        {BLANKS.map((blank) => (
          <div key={blank} className="grid items-center py-1.5">
            <div className="h-18 rounded-[15px] border border-dashed border-input" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <ul aria-label={t('title')} className="grid min-w-0 auto-rows-fr">
      {machines.map((machine) => (
        <AccountLabbyMachineRow key={machine.name} machine={machine} />
      ))}
    </ul>
  );
}
