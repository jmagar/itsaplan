import { ArrowUpRight, ChevronDown } from 'lucide-react';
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
import VmlLink from '@/components/common/agent-sessions/VmlLink';
import type { SessionIssue } from '@/context/agentSessionsContext';
import { vmlLinks } from '@/utils/vmlLinks';

// Where else to look at the work: the session in the person's Labby, and the issue's pages in VML.
export default function SessionOpenMenu({
  labbyUrl,
  issue: { identifier, path },
}: {
  labbyUrl: string;
  issue: Pick<SessionIssue, 'identifier' | 'path'>;
}) {
  const t = useTranslations('labby.openIn');
  const links = vmlLinks(window.location.origin + path);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('label')}
          className="h-7 gap-1 px-2 text-muted-foreground hover:text-foreground has-[>svg]:px-2 max-md:h-11 max-md:min-w-11"
        >
          <ArrowUpRight />
          <span className="@max-lg/session:hidden">{t('label')}</span>
          <ChevronDown className="size-3.5 @max-lg/session:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="session-menu max-w-72">
        <DropdownMenuItem asChild>
          <a href={labbyUrl} target="_blank" rel="noreferrer">
            {t('sessionLabby')}
          </a>
        </DropdownMenuItem>
        {links && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('vml')}</DropdownMenuLabel>
            {(['issue', 'qa'] as const).map((page) => (
              <DropdownMenuItem key={page} asChild>
                <VmlLink href={links[page]}>{t(page, { issue: identifier })}</VmlLink>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem asChild>
              <VmlLink href={links.chat} className="flex-col items-start gap-0">
                {t('chat', { issue: identifier })}
                <span className="text-xs text-muted-foreground">{t('chatHint')}</span>
              </VmlLink>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
