import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LabbySession } from '@/lib/api/endpoints/labby';
import type { IssueQa } from '@/lib/api/endpoints/vml';
import { nextStep } from './nextStep';

const session = (id: number, over: Partial<LabbySession> = {}): LabbySession => ({
  id,
  uri: '',
  title: '',
  provider: 'claude',
  machine: '',
  folder: null,
  agentId: null,
  createdAt: '',
  purpose: null,
  state: 'done',
  run: null,
  ...over,
});

const qa = (over: Partial<IssueQa>): IssueQa => ({
  state: 'none',
  handoff: { developer: 'Ivo', build: 'nightly' },
  key: null,
  url: null,
  why: null,
  batch: null,
  checks: [],
  result: null,
  next: [],
  batches: [],
  ...over,
});

const stepOf = (...args: Parameters<typeof nextStep>) => {
  const { kind, light } = nextStep(...args);
  return `${kind} ${light}`;
};

describe('the next step of an issue', () => {
  it('follows the session, then the pull request', () => {
    assert.equal(stepOf([], false, undefined), 'none idle');
    assert.equal(stepOf([session(1, { state: 'working' })], false, undefined), 'work work');
    assert.equal(stepOf([session(1, { state: 'waiting' })], true, undefined), 'work need');
    assert.equal(stepOf([session(1)], false, undefined), 'work done');
    assert.equal(stepOf([session(1)], true, undefined), 'pull done');
    assert.equal(stepOf([], true, undefined), 'pull idle');
  });

  it('resumes the newest session, however they are listed', () => {
    assert.equal(nextStep([session(4), session(9), session(6)], false, undefined).work?.id, 9);
  });

  it('shows a review until work goes on after it', () => {
    const review = session(5, { purpose: 'review' });
    assert.equal(stepOf([session(2), review], true, undefined), 'review done');
    assert.equal(stepOf([session(7), review], true, undefined), 'pull done');
    const running = session(5, { purpose: 'review', state: 'working' });
    assert.equal(stepOf([session(7), running], true, undefined), 'review work');
  });

  it('puts the QA of a handoff before the sessions', () => {
    const sessions = [session(1, { state: 'working' })];
    assert.equal(stepOf(sessions, true, qa({ state: 'open' })), 'ready idle');
    assert.equal(stepOf(sessions, true, qa({ state: 'own' })), 'own idle');
    assert.equal(stepOf(sessions, true, qa({ state: 'waiting' })), 'batch idle');
    assert.equal(stepOf(sessions, true, qa({ state: 'running' })), 'qa work');
    assert.equal(stepOf(sessions, true, qa({ state: 'none', handoff: null })), 'work work');
    assert.equal(stepOf(sessions, true, qa({ state: 'refused', handoff: null })), 'work work');
  });

  it('asks for the person when the QA does', () => {
    const waits = session(3, { purpose: 'qa', state: 'waiting' });
    assert.equal(stepOf([waits], false, qa({ state: 'running' })), 'qa need');
  });

  it('tells a suggested result from a given one', () => {
    const result = (verdict: 'pass' | 'fail', given: boolean) => ({ verdict, why: '', given });
    const say = (state: 'suggested' | 'over', verdict: 'pass' | 'fail') =>
      stepOf([], false, qa({ state, result: result(verdict, state === 'over') }));
    assert.equal(say('suggested', 'pass'), 'pass need');
    assert.equal(say('suggested', 'fail'), 'fail need');
    assert.equal(say('over', 'pass'), 'passed done');
    assert.equal(say('over', 'fail'), 'failed fail');
  });

  it('follows the session that tests an issue VML does not have', () => {
    const untracked = qa({ state: 'untracked' });
    assert.equal(stepOf([], false, untracked), 'untracked idle');
    assert.equal(stepOf([session(3, { purpose: 'qa' })], false, untracked), 'qa done');
  });
});
