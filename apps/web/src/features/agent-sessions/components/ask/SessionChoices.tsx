import { useTranslations } from 'next-intl';
import type { LabbyQuestion } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';

// The choices of a question.
export default function SessionChoices({
  options,
  picked,
  disabled,
  onPick,
}: {
  options: NonNullable<LabbyQuestion['options']>;
  picked: string[];
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  const t = useTranslations('labby.ask');
  return (
    <div className="mt-2.5 grid gap-1">
      {options.map(({ id, label, description, recommended }) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={picked.includes(id)}
          className={cn(
            'grid rounded-lg bg-muted px-2.5 py-2 text-start outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60',
            picked.includes(id) && 'ring-1 ring-foreground',
          )}
          onClick={() => onPick(id)}
        >
          <span dir="auto" className="font-medium">
            {label}
            {recommended && (
              <span className="ms-2 text-xs font-normal text-muted-foreground">
                {t('recommended')}
              </span>
            )}
          </span>
          {description && (
            <span dir="auto" className="text-[13px] text-muted-foreground">
              {description}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
