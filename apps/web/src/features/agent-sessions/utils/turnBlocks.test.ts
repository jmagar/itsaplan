import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readableInput, turnBlocks, type LabbyStep } from './turnBlocks';

const step = (id: string): LabbyStep => ({
  kind: 'tool',
  id,
  name: 'Read',
  title: `Read ${id}`,
  state: 'done',
  input: null,
  output: null,
});

describe('turnBlocks', () => {
  it('puts steps that follow one another together, in their place', () => {
    const text = { kind: 'text' as const, text: 'Looking' };
    assert.deepEqual(turnBlocks([step('a'), step('b'), text, step('c')]), [
      { kind: 'steps', steps: [step('a'), step('b')] },
      text,
      { kind: 'steps', steps: [step('c')] },
    ]);
  });
});

describe('readableInput', () => {
  it('shows a command as it runs, and never less than was given', () => {
    assert.equal(readableInput('{"command":"git push","description":"Push"}'), 'git push');
    assert.equal(readableInput('{"command":["git","push"]}'), 'git push');
    assert.match(readableInput('{"command":"ls","sandbox":false}'), /"sandbox": false/);
    assert.equal(readableInput('{"path":"/a"}'), '{\n  "path": "/a"\n}');
    assert.equal(readableInput('plain'), 'plain');
  });
});
