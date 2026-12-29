import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LabbySessionView, LabbyTurn } from '@/lib/api/endpoints/labby';
import {
  applyLabbyFrame,
  labbySessionUrl,
  labbyStanding,
  NO_LABBY_SESSION,
  sessionLight,
  waitingFirst,
  type LiveLabbySession,
} from './labbySession';

const head: Omit<LabbySessionView, 'turns'> = {
  title: 'Fix it',
  agent: 'claude',
  state: 'working',
  error: null,
  historyUnread: false,
  waits: [],
  pending: [],
};
const turn = (id: string, ...texts: string[]): LabbyTurn => ({
  id,
  text: `ask ${id}`,
  startedAt: null,
  state: 'working',
  parts: texts.map((text) => ({ kind: 'text', text })),
});
const open = (...turns: LabbyTurn[]): LiveLabbySession =>
  applyLabbyFrame(NO_LABBY_SESSION, { type: 'session', session: { ...head, turns } });
const texts = (live: LiveLabbySession) =>
  live.session!.turns.map((each) => each.parts.map((part) => ('text' in part ? part.text : '')));

describe('applyLabbyFrame', () => {
  it('replaces a turn from the part that changed, and adds a new one', () => {
    const before = open(turn('a', 'one'), turn('b', 'x', 'y'));
    const after = applyLabbyFrame(before, {
      type: 'change',
      session: { ...head, state: 'waiting' },
      turns: [
        { ...turn('b', 'y and more', 'z'), from: 1 },
        { ...turn('c', 'new'), from: 0 },
      ],
    });
    assert.deepEqual(texts(after), [['one'], ['x', 'y and more', 'z'], ['new']]);
    assert.equal(after.session!.state, 'waiting');
    // An unchanged turn stays the same object, so its row does not render again.
    assert.equal(after.session!.turns[0], before.session!.turns[0]);
  });

  it('keeps what it shows while the connection is down, and starts over after it', () => {
    const offline = { type: 'offline', error: 'gone', code: 'LABBY_UNREACHABLE', final: false };
    const down = applyLabbyFrame(open(turn('a', 'one')), offline as never);
    assert.deepEqual(texts(down), [['one']]);
    assert.deepEqual(down.offline, { error: 'gone', code: 'LABBY_UNREACHABLE', final: false });
    const back = applyLabbyFrame(down, { type: 'session', session: { ...head, turns: [] } });
    assert.deepEqual(back, { session: { ...head, turns: [] }, offline: null });
  });
});

describe('labbyStanding', () => {
  const offline = (code: string | null, final = false) => ({ error: 'No', code, final });

  it('says how the last turn of an idle session ended', () => {
    const live = open({ ...turn('a'), state: 'stopped' });
    assert.equal(labbyStanding(live, 'working'), 'working');
    live.session!.state = 'idle';
    assert.equal(labbyStanding(live, 'working'), 'stopped');
  });

  it('goes by the list until something arrives, and says when the machine is away', () => {
    assert.equal(labbyStanding(NO_LABBY_SESSION, 'done'), 'done');
    const away = { session: null, offline: offline('LABBY_UNREACHABLE') };
    assert.equal(labbyStanding(away, 'working'), 'offline');
    const starting = { session: null, offline: offline('LABBY_NOT_STARTED') };
    assert.equal(labbyStanding(starting, 'starting'), 'starting');
    const never = { session: null, offline: offline('LABBY_NO_SESSION', true) };
    assert.equal(labbyStanding(never, 'starting'), 'failed');
  });
});

describe('waitingFirst', () => {
  it('puts what needs the person on top and keeps the rest in its order', () => {
    const sessions = (['done', 'waiting', 'working', 'waiting'] as const).map((state, id) => ({
      id,
      state,
    }));
    assert.deepEqual(
      waitingFirst(sessions).map(({ id }) => id),
      [1, 3, 0, 2],
    );
  });
});

describe('sessionLight', () => {
  it('is lit while the agent works or needs the person, and once it ended', () => {
    const states = ['starting', 'working', 'waiting', 'done', 'failed'] as const;
    assert.deepEqual(states.map(sessionLight), ['work', 'work', 'need', 'done', 'fail']);
  });

  it('is gray while nothing goes on', () => {
    const states = ['idle', 'stopped', 'offline'] as const;
    assert.deepEqual(states.map(sessionLight), ['idle', 'idle', 'idle']);
  });
});

describe('labbySessionUrl', () => {
  it('opens the session in Labby, on the machine it runs on', () => {
    const session = { uri: 'ahp-session:/a-1', machine: '' };
    assert.equal(
      labbySessionUrl('https://labby.test', session),
      'https://labby.test/?chat=ahp-session%3A%2Fa-1',
    );
    assert.equal(
      labbySessionUrl('https://labby.test', { ...session, machine: 'my laptop' }),
      'https://labby.test/?chat=ahp-session%3A%2Fa-1&machine=my+laptop',
    );
  });
});
