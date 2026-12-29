import { ChevronDown, Layers, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { IssueQa } from '@/lib/api/endpoints/vml';
import { useAddIssueToBatch } from '@/services/vml.service';

// Puts the issue with others whose QA one agent does together: those that wait to be started, or a
// batch that runs already.
export default function AddToBatchMenu({
  issueId,
  next,
  batches,
}: {
  issueId: number;
  next: IssueQa['next'];
  batches: IssueQa['batches'];
}) {
  const t = useTranslations('labby.next');
  const add = useAddIssueToBatch(issueId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={add.isPending}>
          <Layers />
          {t('addToBatch')}
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="session-menu w-72 max-w-[90vw]">
        {next.length > 0 ? (
          <>
            <DropdownMenuLabel>{t('waitingBatch')}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => add.mutate(null)}>
              <Layers />
              {next.map(({ identifier }) => identifier).join(', ')}
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem onSelect={() => add.mutate(null)}>
            <Plus />
            <span className="grid">
              {t('newBatch')}
              <span className="text-xs text-muted-foreground">{t('newBatchHint')}</span>
            </span>
          </DropdownMenuItem>
        )}
        {batches.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('runningBatches')}</DropdownMenuLabel>
            {batches.map(({ session, keys }) => (
              <DropdownMenuItem key={session} onSelect={() => add.mutate(session)}>
                <Layers />
                {keys.join(', ')}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
