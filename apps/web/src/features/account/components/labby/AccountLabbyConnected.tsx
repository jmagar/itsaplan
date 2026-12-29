import { useState } from 'react';
import { CircleCheck, TriangleAlert, Unplug } from 'lucide-react';
import { useTranslations } from 'next-intl';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import type { LabbyConnection, LabbyMachine } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';
import { useLabbyMachinesQuery, useRemoveLabbyConnection } from '@/services/labby.service';
import { labbyHost } from '@/utils/labbySession';
import AccountLabbyMap from './AccountLabbyMap';
import AccountLabbyProblem from './AccountLabbyProblem';

const LOOKS = {
  connected: { icon: CircleCheck, light: 'done', look: 'text-emerald-600 dark:text-emerald-400' },
  signedOut: { icon: TriangleAlert, light: 'need', look: 'text-warning' },
  unreachable: { icon: Unplug, light: 'fail', look: 'text-destructive' },
} as const;
const NO_MACHINES: LabbyMachine[] = [];

// The connected Labby with its machines, or with what is wrong and the step that helps.
export default function AccountLabbyConnected({ connection }: { connection: LabbyConnection }) {
  const t = useTranslations('labby.connection');
  const [leaving, setLeaving] = useState(false);
  const signedOut = connection.error !== null;
  const machines = useLabbyMachinesQuery(!signedOut);
  const remove = useRemoveLabbyConnection();

  let state: keyof typeof LOOKS = 'connected';
  if (signedOut) state = 'signedOut';
  else if (machines.isError) state = 'unreachable';

  const { icon: Icon, light, look } = LOOKS[state];

  return (
    <div className="flex flex-col gap-3">
      {state !== 'connected' && (
        <AccountLabbyProblem
          kind={state}
          url={connection.url}
          busy={machines.isFetching}
          onRetry={() => void machines.refetch()}
        />
      )}
      <AccountLabbyMap
        light={light}
        machines={(state === 'connected' && machines.data) || NO_MACHINES}
      >
        <p dir="ltr" className="truncate text-start text-muted-foreground">
          {labbyHost(connection.url)}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <Icon aria-hidden className={cn('size-3.5', look)} />
            {t(state)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="-me-3 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setLeaving(true)}
          >
            {t('disconnect')}
          </Button>
        </div>
      </AccountLabbyMap>
      {state === 'connected' && <p className="text-xs text-muted-foreground">{t('ready')}</p>}
      {leaving && (
        <ConfirmDialog
          title={t('disconnectTitle')}
          confirmLabel={t('disconnect')}
          onClose={() => setLeaving(false)}
          onConfirm={async () => {
            await remove.mutateAsync();
          }}
        >
          <p className="text-sm text-muted-foreground">{t('disconnectHint')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
