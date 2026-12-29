import { ChevronDown, Layers, X } from 'lucide-react';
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
import { useLeaveIssueBatch } from '@/services/vml.service';

// The issues that wait for the next batch, this one among them.
export default function QaBatchMenu({
  issueId,
  issues,
}: {
  issueId: number;
  issues: IssueQa['next'];
}) {
  const t = useTranslations('labby.next');
  const leave = useLeaveIssueBatch(issueId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={leave.isPending}>
          <Layers />
          {t('seeBatch')}
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="session-menu w-93 max-w-[90vw]">
        <DropdownMenuLabel>{t('together')}</DropdownMenuLabel>
        {issues.map((each) => (
          <div key={each.issueId} className="flex items-baseline gap-2 px-2 py-1.5 text-sm">
            <span className="shrink-0 text-muted-foreground">{each.identifier}</span>
            <span dir="auto" className="min-w-0 flex-1">
              {each.title}
            </span>
            {each.issueId === issueId && (
              <span className="shrink-0 text-xs text-muted-foreground">{t('thisOne')}</span>
            )}
          </div>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => leave.mutate()}>
          <X />
          {t('takeOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
