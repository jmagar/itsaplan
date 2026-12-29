import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LabbyQuestion, LabbyQuestionWait } from '@/lib/api/endpoints/labby';
import { answerOf, firstDraft, isAnswered, writtenQuestion } from './answers';

const question = (over: Partial<LabbyQuestion>): LabbyQuestion => ({
  id: 'q',
  kind: 'text',
  message: 'Which?',
  ...over,
});
const options = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
];

describe('answers', () => {
  it('writes each kind of answer as the protocol has it', () => {
    const own = { picked: [], text: ' mine ' };
    assert.deepEqual(answerOf(question({ kind: 'single-select', options }), own), {
      state: 'skipped',
      freeformValues: ['mine'],
    });
    const picked = { picked: ['a', 'b'], text: '' };
    assert.deepEqual(answerOf(question({ kind: 'multi-select', options }), picked), {
      state: 'submitted',
      value: { kind: 'selected-many', value: ['a', 'b'] },
    });
    assert.deepEqual(answerOf(question({ kind: 'boolean' }), { picked: ['false'], text: '' }), {
      state: 'submitted',
      value: { kind: 'boolean', value: false },
    });
    assert.deepEqual(answerOf(question({ kind: 'integer' }), { picked: [], text: '3' }), {
      state: 'submitted',
      value: { kind: 'number', value: 3 },
    });
    assert.deepEqual(answerOf(question({}), { picked: [], text: '' }), { state: 'skipped' });
  });

  it('holds back an answer that is missing or out of range', () => {
    const count = question({ kind: 'integer', min: 1, max: 5 });
    assert.equal(isAnswered(count, { picked: [], text: '9' }), false);
    assert.equal(isAnswered(count, { picked: [], text: '1.5' }), false);
    assert.equal(isAnswered(count, { picked: [], text: '' }), true);
    assert.equal(isAnswered(question({ required: true }), { picked: [], text: ' ' }), false);
  });

  it('starts with the answer the agent suggests', () => {
    const suggested = question({ kind: 'single-select', options, defaultValue: 'b' });
    assert.deepEqual(firstDraft(suggested), { picked: ['b'], text: '' });
    assert.deepEqual(firstDraft(question({ defaultValue: 'x' })), { picked: [], text: 'x' });
  });

  it('lets the message box answer one question that takes text', () => {
    const wait = (...questions: LabbyQuestion[]): LabbyQuestionWait => ({
      kind: 'question',
      chat: 'ahp-chat:/a',
      requestId: 'r',
      message: '',
      link: null,
      questions,
    });
    const choice = question({ kind: 'single-select', options });
    assert.equal(writtenQuestion(wait(choice)), null);
    const open = { ...choice, allowFreeformInput: true };
    assert.equal(writtenQuestion(wait(open)), open);
    assert.equal(writtenQuestion(wait(open, open)), null);
    const several = { ...open, kind: 'multi-select' as const };
    assert.equal(writtenQuestion(wait(several)), null);
    const bare = { ...several, options: [] };
    assert.equal(writtenQuestion(wait(bare)), bare);
  });
});
