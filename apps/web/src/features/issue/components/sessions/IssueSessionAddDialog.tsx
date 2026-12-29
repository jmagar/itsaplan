import { useState } from 'react';
import { useTranslations } from 'next-intl';
import AgentMark from '@/components/common/agent-chat/AgentMark';
import Modal from '@/components/common/overlay/Modal';
import LoadFailed from '@/components/common/page/LoadFailed';
import RelativeTime from '@/components/common/RelativeTime';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useAttachLabbySession,
  useLabbyHostedSessionsQuery,
  useLabbyMachinesQuery,
} from '@/services/labby.service';
import { labbyAgentName } from '@/utils/labbySession';

// Radix keeps '' for no choice, and it is the name of the Labby itself.
const ITSELF = ':itself';

// Adds a session the person started elsewhere, from the ones on a machine of theirs.
export default function IssueSessionAddDialog({
  issueId,
  identifier,
  onClose,
}: {
  issueId: number;
  identifier: string;
  onClose: () => void;
}) {
  const t = useTranslations('labby');
  const [machine, setMachine] = useState('');
  const machines = useLabbyMachinesQuery().data ?? [];
  const hosted = useLabbyHostedSessionsQuery(machine);
  const attach = useAttachLabbySession(issueId);
  return (
    <Modal
      title={t('add.title', { issue: identifier })}
      description={t('add.hint')}
      onClose={onClose}
    >
      {machines.length > 1 && (
        <Select
          value={machine || ITSELF}
          onValueChange={(name) => setMachine(name === ITSELF ? '' : name)}
        >
          <SelectTrigger size="sm" className="mb-3 w-fit" aria-label={t('add.machine')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {machines.map(({ name, label, connected }) => (
              <SelectItem key={name} value={name || ITSELF} disabled={!connected}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {hosted.isLoading && <ListSkeleton rows={4} rowClassName="h-11" />}
      {hosted.isError && <LoadFailed onRetry={() => void hosted.refetch()} />}
      {hosted.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('add.none')}</p>
      )}
      <ul className="-mx-2">
        {hosted.data?.map(({ uri, title, provider, modifiedAt }) => (
          <li key={uri}>
            <button
              type="button"
              disabled={attach.isPending}
              className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg p-2 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => attach.mutate({ machine, uri }, { onSuccess: onClose })}
            >
              <AgentMark name={labbyAgentName(provider)} />
              <bdi className="truncate">{title || t('untitled')}</bdi>
              <span className="text-xs text-muted-foreground">{t('add.add')}</span>
              <span className="col-start-2 text-xs text-muted-foreground">
                {labbyAgentName(provider)} · <RelativeTime value={modifiedAt} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
