import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { vmlLinks, vmlSessionLink } from './vmlLinks';

describe('vmlLinks', () => {
  it('names the pages of an issue', () => {
    assert.deepEqual(vmlLinks('MKT-12'), {
      issue: 'vml://issues/MKT-12',
      qa: 'vml://qa/MKT-12',
      job: 'vml://jobs/MKT-12',
      chat: 'vml://chats/new/MKT-12',
    });
  });

  it('names one session by the id it has on the Labby', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    assert.equal(vmlSessionLink(`ahp-session:/${id}`), `vml://chats/${id}`);
    for (const uri of ['ahp-session:/other', `ahp-session:/${id}/../x`, id]) {
      assert.equal(vmlSessionLink(uri), null);
    }
  });

  it('has none for a key that VML would not know', () => {
    for (const key of ['ПРО-1', 'TOOLONGAKEY-1', 'MKT-1/../2']) assert.equal(vmlLinks(key), null);
  });
});
