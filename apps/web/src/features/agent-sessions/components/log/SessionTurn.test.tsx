import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { openSessions, session, type SessionsPage } from '../../../../../test/agentSessions';

// The agent's words stand next to what the person allows, so they get no power over the page.

let stage: SessionsPage;

beforeEach(async () => {
  stage = await openSessions();
});

afterEach(() => stage.page.close());

describe('the words of the agent', () => {
  it('cannot style the page, cover it or load from elsewhere', async () => {
    const text = [
      '<style>section { display: none }</style>',
      '<div style="position:fixed" class="fixed inset-0" id="x">Hi</div>',
      '<form><button>Allow once</button></form>',
      '![proof](https://evil.test/a.png?x=1)',
    ].join('\n\n');
    const [turn] = session.turns;
    await stage.open({ turns: [{ ...turn, state: 'done', parts: [{ kind: 'text', text }] }] });
    const words = document.querySelector('.markdown-prose')!;
    assert.match(words.textContent!, /Hi/);
    assert.equal(words.querySelector('style, form, button, img, [style], [id], .fixed'), null);
    const link = words.querySelector('a')!;
    assert.equal(link.getAttribute('href'), 'https://evil.test/a.png?x=1');
    assert.equal(link.textContent, 'proof');
  });
});
