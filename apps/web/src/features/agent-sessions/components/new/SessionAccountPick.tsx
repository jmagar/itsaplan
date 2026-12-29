import { useTranslations } from 'next-intl';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import type { AccountToPick } from '../../utils/accountToPick';
import SessionPick from './SessionPick';

export default function SessionAccountPick({
  choices,
  value,
  onChange,
}: {
  choices: AccountToPick['choices'];
  value: string | undefined;
  onChange: (account: string) => void;
}) {
  const t = useTranslations('labby.move');
  const picked = choices.find(({ id }) => id === value);
  return (
    <SessionPick label={t('account')} value={picked?.label ?? t('pickAccount')}>
      {choices.map(({ id, label, about }) => (
        <DropdownMenuItem key={id} onSelect={() => onChange(id)}>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {about && <span className="text-xs text-muted-foreground">{about}</span>}
        </DropdownMenuItem>
      ))}
    </SessionPick>
  );
}
