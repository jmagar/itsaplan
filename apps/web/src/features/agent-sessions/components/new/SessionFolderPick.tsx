import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import SessionPick from './SessionPick';

// The folder the agent works in: one used before, the machine's own, or a path written here.
export default function SessionFolderPick({
  used,
  value,
  unset,
  onChange,
}: {
  used: string[];
  value: string | null;
  // What no folder stands for.
  unset: string;
  onChange: (folder: string | null) => void;
}) {
  const t = useTranslations('labby.new');
  const [writing, setWriting] = useState(false);

  if (writing) {
    const invalid = !!value && !value.startsWith('/');
    return (
      <>
        <label htmlFor="session-folder" className="text-muted-foreground">
          {t('folder')}
        </label>
        <div>
          <Input
            id="session-folder"
            dir="ltr"
            autoFocus
            className="h-8.5"
            placeholder={t('folderPlaceholder')}
            value={value ?? ''}
            aria-invalid={invalid}
            onChange={(e) => onChange(e.target.value || null)}
          />
          {invalid && <p className="mt-1 text-xs text-destructive">{t('folderInvalid')}</p>}
        </div>
      </>
    );
  }
  return (
    <SessionPick label={t('folder')} value={value ?? unset}>
      {used.length > 0 && (
        <>
          <DropdownMenuLabel>{t('folderUsed')}</DropdownMenuLabel>
          {used.map((folder) => (
            <DropdownMenuItem key={folder} onSelect={() => onChange(folder)}>
              <span dir="ltr" className="truncate">
                {folder}
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem onSelect={() => onChange(null)}>{unset}</DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          onChange(null);
          setWriting(true);
        }}
      >
        {t('folderOther')}
      </DropdownMenuItem>
    </SessionPick>
  );
}
