import { useState } from 'react';
import { useTranslations } from 'next-intl';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import type { LabbyConnection } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';
import { useLabbyMachinesQuery, useRemoveLabbyConnection } from '@/services/labby.service';
import { labbyHost } from '@/utils/labbySession';
import AccountLabbyMachines from './AccountLabbyMachines';
import AccountLabbyProblem from './AccountLabbyProblem';

// The connected Labby with its machines, or with what is wrong and the step that helps.
export default function AccountLabbyConnected({ connection }: { connection: LabbyConnection }) {
  const t = useTranslations('labby.connection');
  const [leaving, setLeaving] = useState(false);
  const signedOut = connection.error !== null;
  const machines = useLabbyMachinesQuery(!signedOut);
  const remove = useRemoveLabbyConnection();

  let state: 'signedOut' | 'unreachable' | 'connected' = 'connected';
  if (signedOut) state = 'signedOut';
  else if (machines.isError) state = 'unreachable';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg bg-muted/30 p-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">{t('name')}</p>
          <p dir="ltr" className="truncate text-start text-xs text-muted-foreground">
            {labbyHost(connection.url)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'text-[13px] text-muted-foreground',
              state === 'signedOut' && 'font-medium text-warning',
              state === 'unreachable' && 'font-medium text-destructive',
            )}
          >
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
      </div>
      {state !== 'connected' && (
        <AccountLabbyProblem
          kind={state}
          url={connection.url}
          busy={machines.isFetching}
          onRetry={() => void machines.refetch()}
        />
      )}
      {machines.data && state === 'connected' && <AccountLabbyMachines machines={machines.data} />}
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
