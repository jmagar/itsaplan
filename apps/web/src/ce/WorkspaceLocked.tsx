'use client';

import { useTranslations } from 'next-intl';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';

// What a locked workspace shows in place of its pages: its owner has more workspaces than
// the instance allows one person, so the api answers WORKSPACE_LOCKED for everything in it.
// A build that locks workspaces for a reason of its own replaces it with one that gives it.
export default function WorkspaceLocked() {
  const t = useTranslations('teams.workspace.locked');

  return (
    <Empty>
      <EmptyHeader className="max-w-md">
        <EmptyTitle>{t('title')}</EmptyTitle>
        <EmptyDescription>{t('description')}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
