import type { ReactNode } from 'react';
import { RadioTower } from 'lucide-react';
import { useTranslations } from 'next-intl';
import SessionMark from '@/components/common/agent-sessions/SessionMark';
import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import type { SessionLight } from '@/utils/labbySession';
import AccountLabbyBeams from './AccountLabbyBeams';
import AccountLabbyMachines from './AccountLabbyMachines';

// Labby and the machines it leads to. On a narrow page they stand under it.
export default function AccountLabbyMap({
  light,
  machines,
  children,
}: {
  light: SessionLight;
  // Empty while they are not known.
  machines: LabbyMachine[];
  // What stands under Labby's name.
  children: ReactNode;
}) {
  const t = useTranslations('labby.connection');
  return (
    <div className="@container">
      <div
        data-live={light}
        className="session-live session-map grid rounded-[20px] border border-divider p-3.5 @2xl:grid-cols-[minmax(0,15rem)_minmax(3rem,1fr)_minmax(0,19rem)] @2xl:p-6"
      >
        <div className="session-hub min-w-0 self-center rounded-[18px] border bg-card p-5 text-sm">
          <SessionMark lit icon={RadioTower} className="size-11.5 rounded-[14px]" />
          <p className="mt-3.5 text-lg font-semibold tracking-[-0.015em]">{t('name')}</p>
          {children}
        </div>
        <AccountLabbyBeams machines={machines} />
        <AccountLabbyMachines machines={machines} />
      </div>
    </div>
  );
}
