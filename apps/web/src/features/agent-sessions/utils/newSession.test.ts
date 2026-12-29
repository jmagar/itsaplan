import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { knownConfig, moveTargets, splitSettings, startingPoint } from './newSession';

const setting = (id: string, ...values: string[]) => ({
  id,
  title: id,
  description: null,
  choices: values.map((value) => ({ value, label: value })),
});

describe('moveTargets', () => {
  it('goes from Labby to any machine that is there, and from a machine only to Labby', () => {
    const machines = [
      { name: '', label: 'labby', connected: true },
      { name: 'laptop', label: 'laptop', connected: true },
      { name: 'desktop', label: 'desktop', connected: true },
      { name: 'attic', label: 'attic', connected: false },
    ];
    const names = (from: string) => moveTargets(machines, from).map(({ name }) => name);
    assert.deepEqual(names(''), ['laptop', 'desktop']);
    assert.deepEqual(names('laptop'), ['']);
  });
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
