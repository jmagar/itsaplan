import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { push } from '../../../../test/agentSessions';
import { waitKey } from './waits';

describe('waitKey', () => {
  it('tells waits apart by chat, turn, call and what of the call waits', () => {
    const others = [
      { ...push, chat: 'ahp-chat:/b' },
      { ...push, turnId: 't2' },
      { ...push, toolCallId: 'call-2' },
      { ...push, forResult: true },
    ];
    assert.equal(new Set([push, ...others].map(waitKey)).size, 5);
    assert.equal(waitKey({ ...push }), waitKey(push));
  });
});
