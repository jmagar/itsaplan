import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { openSessions, type SessionsPage } from '../../test/agentSessions';
import { useLabbyConnectionQuery } from './labby.service';

let stage: SessionsPage;

beforeEach(async () => {
  stage = await openSessions();
});

afterEach(() => stage.page.close());

const asked = () => stage.asked.filter((path) => path === '/labby/connection').length;

function Connection() {
  return <p>{useLabbyConnectionQuery().data ? 'yes' : 'no'}</p>;
}

describe('useLabbyConnectionQuery', () => {
  it('asks once for all pages, also of a person without a Labby', async () => {
    stage.api['/labby/connection'] = () => Response.json({ connection: null });
    await stage.page.render(<Connection key="one" />);
    await stage.page.render(<Connection key="two" />);
    assert.equal(asked(), 1);
  });
});
