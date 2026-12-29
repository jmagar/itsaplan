import { useTranslations } from 'next-intl';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import type { LabbySetting } from '@/lib/api/endpoints/labby';
import SessionPick from './SessionPick';

// A setting of the agent, which has its own name and choices.
export default function SessionSettingPick({
  setting,
  value,
  onChange,
}: {
  setting: LabbySetting;
  value: string | boolean | undefined;
  onChange: (value: string | boolean | undefined) => void;
}) {
  const t = useTranslations('labby.new');
  const picked = setting.choices.find((choice) => choice.value === value);
  return (
    <SessionPick label={setting.title} value={picked?.label ?? t('default')}>
      <DropdownMenuItem onSelect={() => onChange(undefined)}>{t('default')}</DropdownMenuItem>
      {setting.choices.map((choice) => (
        <DropdownMenuItem key={String(choice.value)} onSelect={() => onChange(choice.value)}>
          {choice.label}
        </DropdownMenuItem>
      ))}
    </SessionPick>
  );
}
