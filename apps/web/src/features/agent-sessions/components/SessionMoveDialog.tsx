import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Modal from '@/components/common/overlay/Modal';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import type { LabbySession } from '@/lib/api/endpoints/labby';
import {
  useIssueLabbySessionsQuery,
  useLabbyMachinesQuery,
  useMoveLabbySession,
} from '@/services/labby.service';
import { useMounted } from '../hooks/useMounted';
import { accountToPick } from '../utils/accountToPick';
import { moveTargets } from '../utils/newSession';
import SessionAccountPick from './new/SessionAccountPick';
import SessionFolderPick from './new/SessionFolderPick';
import SessionMachinePick from './new/SessionMachinePick';

// Takes the session to another machine of the person, where it goes on.
export default function SessionMoveDialog({
  session,
  issueId,
  onClose,
}: {
  session: LabbySession;
  issueId: number | null;
  onClose: () => void;
}) {
  const t = useTranslations('labby.move');
  const query = useLabbyMachinesQuery();
  const folders = useIssueLabbySessionsQuery(issueId).data?.folders ?? [];
  const move = useMoveLabbySession(issueId);
  const mounted = useMounted();
  const [picked, setPicked] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  // By agent. They are of one machine, so another one starts without.
  const [accounts, setAccounts] = useState<Record<string, string>>({});
  const needed = accountToPick(move.error);
  const unpicked = needed?.choices.every(({ id }) => id !== accounts[needed.provider]) ?? false;
  const named = Object.keys(accounts).length > 0 && { accounts };
  const machines = moveTargets(query.data ?? [], session.machine);
  const machine = machines.find(({ name }) => name === picked) ?? machines[0];

  // Once it is somewhere else, whoever moved it, what is picked here means another move.
  const [from] = useState(session.machine);
  const gone = session.machine !== from;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);

  // It goes on when this is closed meanwhile, and then a toast says how it went.
  async function start() {
    try {
      await move.mutateAsync({ id: session.id, machine: machine.name, folder, ...named });
      toast.success(t('moved', { machine: machine.label }));
      onClose();
    } catch (error) {
      if (!mounted.current && error instanceof Error) toast.error(error.message);
    }
  }

  return (
    <Modal title={t('title')} description={t('hint')} onClose={onClose}>
      {query.isLoading && <ListSkeleton rows={2} rowClassName="h-8.5" />}
      {query.isError && <LoadFailed onRetry={() => void query.refetch()} />}
      {query.data && !machine && <p className="text-sm text-muted-foreground">{t('none')}</p>}
      {machine && (
        <>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 text-sm">
            <SessionMachinePick
              machines={machines}
              value={machine.name}
              onChange={(name) => {
                setPicked(name);
                setFolder(null);
                setAccounts({});
                move.reset();
              }}
            />
            <SessionFolderPick
              key={machine.name}
              used={folders.filter((each) => each.machine === machine.name).map((e) => e.folder)}
              value={folder}
              unset={t('sameFolder')}
              onChange={setFolder}
            />
            {needed && (
              <SessionAccountPick
                choices={needed.choices}
                value={accounts[needed.provider]}
                onChange={(id) => setAccounts({ ...accounts, [needed.provider]: id })}
              />
            )}
          </div>
          {move.error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {move.error.message}
            </p>
          )}
          <Button
            className="mt-4"
            disabled={move.isPending || unpicked || (folder !== null && !folder.startsWith('/'))}
            onClick={() => void start()}
          >
            {t(move.isPending ? 'moving' : 'submit')}
          </Button>
        </>
      )}
    </Modal>
  );
}
