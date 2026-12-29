import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Modal from '@/components/common/overlay/Modal';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import type { OwnLabbySession } from '@/lib/api/endpoints/labby';
import {
  useIssueLabbySessionsQuery,
  useLabbyMachinesQuery,
  useMoveLabbySession,
} from '@/services/labby.service';
import { moveTargets } from '../utils/newSession';
import SessionFolderPick from './new/SessionFolderPick';
import SessionMachinePick from './new/SessionMachinePick';

// Takes the session to another machine of the person, where it goes on.
export default function SessionMoveDialog({
  session,
  onClose,
}: {
  session: OwnLabbySession;
  onClose: () => void;
}) {
  const t = useTranslations('labby.move');
  const query = useLabbyMachinesQuery();
  const folders = useIssueLabbySessionsQuery(session.issue.id).data?.folders ?? [];
  const move = useMoveLabbySession(session.issue.id);
  const [picked, setPicked] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const machines = moveTargets(query.data ?? [], session.machine);
  const machine = machines.find(({ name }) => name === picked) ?? machines[0];

  const start = () =>
    move.mutate(
      { id: session.id, machine: machine.name, folder },
      {
        onSuccess: () => {
          toast.success(t('moved', { machine: machine.label }));
          onClose();
        },
      },
    );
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
              }}
            />
            <SessionFolderPick
              key={machine.name}
              used={folders.filter((each) => each.machine === machine.name).map((e) => e.folder)}
              value={folder}
              unset={t('sameFolder')}
              onChange={setFolder}
            />
          </div>
          {move.error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {move.error.message}
            </p>
          )}
          <Button
            className="mt-4"
            disabled={move.isPending || (folder !== null && !folder.startsWith('/'))}
            onClick={start}
          >
            {t(move.isPending ? 'moving' : 'submit')}
          </Button>
        </>
      )}
    </Modal>
  );
}
