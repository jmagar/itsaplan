import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { vmlLinks, vmlSessionLink } from './vmlLinks';

describe('vmlLinks', () => {
  it('names the pages of an issue', () => {
    assert.deepEqual(vmlLinks('https://plan.test/acme/ops/issue/MKT-12'), {
      issue: 'vml://issues/plan.test/acme/ops/issue/MKT-12',
      qa: 'vml://qa/plan.test/acme/ops/issue/MKT-12',
      chat: 'vml://chats/new/plan.test/acme/ops/issue/MKT-12',
    });
  });

  it('names one session by the id it has on the Labby', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    assert.equal(vmlSessionLink(`ahp-session:/${id}`), `vml://chats/${id}`);
    for (const uri of ['ahp-session:/other', `ahp-session:/${id}/../x`, id]) {
      assert.equal(vmlSessionLink(uri), null);
    }
  });

  it('has none for a page that VML would not take', () => {
    for (const page of [
      'MKT-12',
      'http://plan.test/ops/issue/MKT-12',
      'https://plan.test:3000/ops/issue/MKT-12',
      'https://plan.test/%D0%9F/issue/MKT-12',
      'https://plan.test/ops/issue/TOOLONGAKEY-1',
      'https://plan.test/ops/issue/MKT-1/../2',
    ]) {
      assert.equal(vmlLinks(page), null);
    }
  });
});
