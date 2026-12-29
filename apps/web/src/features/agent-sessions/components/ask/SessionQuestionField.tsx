import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import type { LabbyQuestion } from '@/lib/api/endpoints/labby';
import type { AnswerDraft } from '../../utils/answers';
import SessionChoices from './SessionChoices';

// One question of the agent and what answers it.
export default function SessionQuestionField({
  question,
  draft,
  disabled,
  onChange,
}: {
  question: LabbyQuestion;
  draft: AnswerDraft;
  disabled: boolean;
  onChange: (draft: AnswerDraft) => void;
}) {
  const t = useTranslations('labby.ask');
  const { kind, title, message, required, format, allowFreeformInput } = question;
  const options =
    kind === 'boolean'
      ? [
          { id: 'true', label: t('yes') },
          { id: 'false', label: t('no') },
        ]
      : (question.options ?? []);
  const many = kind === 'multi-select';
  const name = title || message;

  function pick(id: string) {
    const without = draft.picked.filter((each) => each !== id);
    const on = without.length === draft.picked.length;
    onChange({ ...draft, picked: many ? [...without, ...(on ? [id] : [])] : [id] });
  }

  let type = 'text';
  if (kind === 'number' || kind === 'integer') type = 'number';
  else if (format === 'date') type = 'date';

  return (
    <div role="group" aria-label={name} className="mt-3">
      <p dir="auto" className="font-medium text-pretty">
        {name}
        {required && (
          <span className="ms-2 text-xs font-normal text-muted-foreground">{t('required')}</span>
        )}
      </p>
      {title && message && message !== title && (
        <p dir="auto" className="text-pretty text-muted-foreground">
          {message}
        </p>
      )}
      {options.length > 0 && (
        <SessionChoices options={options} picked={draft.picked} disabled={disabled} onPick={pick} />
      )}
      {(options.length === 0 || allowFreeformInput) && (
        <Input
          dir="auto"
          type={type}
          step={kind === 'integer' ? 1 : 'any'}
          min={question.min}
          max={question.max}
          aria-label={options.length > 0 ? `${name}: ${t('own')}` : name}
          placeholder={options.length > 0 ? t('own') : undefined}
          className="mt-2 h-8.5"
          disabled={disabled}
          value={draft.text}
          onChange={(e) => onChange({ ...draft, text: e.target.value })}
        />
      )}
    </div>
  );
}
