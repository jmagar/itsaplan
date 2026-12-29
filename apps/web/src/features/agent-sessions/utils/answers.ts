import type { LabbyAnswer, LabbyQuestion, LabbyWait } from '@/lib/api/endpoints/labby';

// What the person put in for one question: the choices by their ids, and text.
export interface AnswerDraft {
  picked: string[];
  text: string;
}

export const NO_ANSWER: AnswerDraft = { picked: [], text: '' };

export function firstDraft({ defaultValue, options, kind }: LabbyQuestion): AnswerDraft {
  if (defaultValue === undefined) return NO_ANSWER;
  const value = String(defaultValue);
  if (kind === 'boolean') return { picked: [value], text: '' };
  if (!options?.length) return { picked: [], text: value };
  return { picked: options.some(({ id }) => id === value) ? [value] : [], text: '' };
}

const numeric = ({ kind }: LabbyQuestion) => kind === 'number' || kind === 'integer';

// Whether the answer can go. A question that needs none may stay open.
export function isAnswered(question: LabbyQuestion, { picked, text }: AnswerDraft): boolean {
  const { kind, min, max } = question;
  const written = text.trim();
  if (written && numeric(question)) {
    const value = Number(written);
    if (!Number.isFinite(value) || (kind === 'integer' && !Number.isInteger(value))) return false;
    if ((min !== undefined && value < min) || (max !== undefined && value > max)) return false;
  }
  if (kind === 'multi-select' && picked.length > 0) {
    if ((min !== undefined && picked.length < min) || (max !== undefined && picked.length > max)) {
      return false;
    }
  }
  return !question.required || picked.length > 0 || written !== '';
}

// The answer as the Agent Host Protocol has it.
export function answerOf(question: LabbyQuestion, { picked, text }: AnswerDraft): LabbyAnswer {
  const written = text.trim();
  const freeform = written ? { freeformValues: [written] } : {};
  switch (question.kind) {
    case 'multi-select':
      return picked.length > 0
        ? { state: 'submitted', value: { kind: 'selected-many', value: picked, ...freeform } }
        : { state: 'skipped', ...freeform };
    case 'single-select':
      return picked.length > 0
        ? { state: 'submitted', value: { kind: 'selected', value: picked[0], ...freeform } }
        : { state: 'skipped', ...freeform };
    case 'boolean':
      return picked.length > 0
        ? { state: 'submitted', value: { kind: 'boolean', value: picked[0] === 'true' } }
        : { state: 'skipped' };
    case 'number':
    case 'integer':
      return written
        ? { state: 'submitted', value: { kind: 'number', value: Number(written) } }
        : { state: 'skipped' };
    default:
      return written
        ? { state: 'submitted', value: { kind: 'text', value: text } }
        : { state: 'skipped' };
  }
}

// The one question that the message box can answer, when what it asks is text or takes an own
// answer. Several choices are a form, whose own answer goes with them.
export function writtenQuestion(wait: LabbyWait | null): LabbyQuestion | null {
  if (wait?.kind !== 'question' || wait.questions.length !== 1) return null;
  const [question] = wait.questions;
  const { kind, options = [], allowFreeformInput = false } = question;
  if (kind === 'text') return question;
  const open = kind === 'single-select' || (kind === 'multi-select' && options.length === 0);
  return open && allowFreeformInput ? question : null;
}
