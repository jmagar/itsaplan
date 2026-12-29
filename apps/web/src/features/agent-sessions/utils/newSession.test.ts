import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { knownConfig, splitSettings, startingPoint } from './newSession';

const setting = (id: string, ...values: string[]) => ({
  id,
  title: id,
  description: null,
  choices: values.map((value) => ({ value, label: value })),
});

describe('a new session', () => {
  const lastStart = {
    provider: 'codex',
    machine: 'laptop',
    folder: '/srv/app',
    config: { model: 'small' },
  };

  it('starts as the last one, but not on a machine that is off', () => {
    const laptop = { name: 'laptop', label: 'laptop', connected: true };
    assert.deepEqual(startingPoint({ lastStart }, [laptop]), lastStart);
    assert.deepEqual(startingPoint({ lastStart }, [{ ...laptop, connected: false }]), {
      provider: 'codex',
      machine: '',
      folder: null,
      config: {},
    });
  });

  it('shows the model and the account first, and nothing without a choice', () => {
    const { common, more } = splitSettings([
      setting('effort', 'high'),
      setting('account', 'me'),
      setting('empty'),
      setting('model', 'small'),
    ]);
    assert.deepEqual(
      [common, more].map((each) => each.map(({ id }) => id)),
      [['model', 'account'], ['effort']],
    );
  });

  it('drops a setting that is no longer offered', () => {
    const offered = [setting('model', 'large'), setting('effort', 'high')];
    assert.deepEqual(knownConfig({ model: 'small', effort: 'high' }, offered), { effort: 'high' });
  });
});
