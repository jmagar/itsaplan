import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { vmlLinks } from './vmlLinks';

describe('vmlLinks', () => {
  it('names the pages of an issue', () => {
    assert.deepEqual(vmlLinks('MKT-12'), {
      issue: 'vml://issues/MKT-12',
      qa: 'vml://qa/MKT-12',
      job: 'vml://jobs/MKT-12',
      chat: 'vml://chats/new/MKT-12',
    });
  });

  it('has none for a key that VML would not know', () => {
    for (const key of ['ПРО-1', 'TOOLONGAKEY-1', 'MKT-1/../2']) assert.equal(vmlLinks(key), null);
  });
});
