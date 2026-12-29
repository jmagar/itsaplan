import { useState, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { LabbyQuestion, LabbyQuestionWait } from '@/lib/api/endpoints/labby';
import { useAnswerLabbyQuestion } from '@/services/labby.service';
import {
  answerOf,
  firstDraft,
  isAnswered,
  NO_ANSWER,
  writtenQuestion,
  type AnswerDraft,
} from '../../utils/answers';
import { useSettled } from '../../hooks/useSettled';
import SessionNotice from '../SessionNotice';
import SessionChoices from './SessionChoices';
import SessionQuestionField from './SessionQuestionField';

// What the agent asks. A single choice answers with one press; anything more is a form.
export default function SessionQuestions({
  sessionId,
  wait,
  agent,
  children,
}: {
  sessionId: number;
  wait: LabbyQuestionWait;
  agent: string;
  children: ReactNode;
}) {
  const t = useTranslations('labby.ask');
  const answer = useAnswerLabbyQuestion(sessionId);
  const settled = useSettled();
  const busy = answer.isPending || answer.isSuccess;
  const { questions } = wait;
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>(() =>
    Object.fromEntries(questions.map((question) => [question.id, firstDraft(question)])),
  );
  const draftOf = ({ id }: LabbyQuestion) => drafts[id] ?? NO_ANSWER;
  const only = questions.length === 1 ? questions[0] : null;
  const choices = only?.kind === 'single-select' ? (only.options ?? []) : [];
  const inOnePress = !!only && choices.length > 0;
  // The message box takes the answer.
  const written = !inOnePress && !!writtenQuestion(wait);

  // Null skips the question.
  function send(picked: Record<string, AnswerDraft> | null) {
    if (!settled()) return;
    const answers =
      picked && questions.map((each) => [each.id, answerOf(each, picked[each.id] ?? NO_ANSWER)]);
    answer.mutate({ wait, answers: answers && Object.fromEntries(answers) });
  }

  const title = wait.message || (inOnePress && (only.title || only.message)) || '';
  return (
    <SessionNotice
      icon={CircleHelp}
      tone="ask"
      title={title || t('question', { agent })}
      text={inOnePress && only.message !== title ? only.message : undefined}
      actions={
        <>
          {!inOnePress && !written && (
            <Button
              size="sm"
              disabled={busy || !questions.every((each) => isAnswered(each, draftOf(each)))}
              onClick={() => send(drafts)}
            >
              {t(questions.length > 0 ? 'answer' : 'done')}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto"
            disabled={busy}
            onClick={() => send(null)}
          >
            {t('skip')}
          </Button>
          {children}
        </>
      }
    >
      {wait.link && (
        <Button size="sm" variant="outline" className="mt-2.5" asChild>
          <a href={wait.link} title={wait.link} target="_blank" rel="noreferrer">
            {t('openLink', { host: new URL(wait.link).host })}
          </a>
        </Button>
      )}
      {inOnePress ? (
        <SessionChoices
          options={choices}
          picked={draftOf(only).picked}
          disabled={busy}
          onPick={(id) => send({ [only.id]: { picked: [id], text: '' } })}
        />
      ) : (
        !written &&
        questions.map((question) => (
          <SessionQuestionField
            key={question.id}
            question={question}
            draft={draftOf(question)}
            disabled={busy}
            onChange={(draft) => setDrafts((now) => ({ ...now, [question.id]: draft }))}
          />
        ))
      )}
      {written && only && only.message !== title && (
        <p dir="auto" className="mt-2 text-pretty">
          {only.title || only.message}
        </p>
      )}
    </SessionNotice>
  );
}
