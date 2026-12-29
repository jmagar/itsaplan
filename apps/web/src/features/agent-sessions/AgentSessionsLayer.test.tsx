import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { act } from 'react';
import {
  findButton,
  openMenu,
  pageText,
  press,
  pressItem,
  settle,
  write,
} from '../../../test/page';
import {
  ask,
  issue,
  openSessions,
  push,
  session,
  uuid,
  type SessionsPage,
} from '../../../test/agentSessions';
import common from '../../../messages/en/common.json';
import labby from '../../../messages/en/labby.json';

// The open session, live, in its places; what the person answers and writes; and the round
// button that stands for it while it is closed.

let stage: SessionsPage;

const box = () => document.querySelector<HTMLTextAreaElement>('form textarea')!;

beforeEach(async () => {
  stage = await openSessions();
});

afterEach(() => stage.page.close());

describe('the open session', () => {
  it('pops out and back without connecting again or losing what is typed', async () => {
    await stage.open();
    assert.match(pageText(), /Looking at the queue/);
    await write(box(), 'Mind the footer');
    const typed = box();
    await press(labby.window.popOut);
    assert.equal(stage.shown.place, 'window');
    assert.match(pageText(), /MKT-1 · laptop · \/srv\/app/);
    assert.equal(box(), typed);
    assert.equal(box().value, 'Mind the footer');
    await press(labby.window.dock);
    assert.equal(stage.shown.place, 'beside');
    assert.equal(box().value, 'Mind the footer');
    assert.equal(stage.streams.length, 1);
    assert.deepEqual(stage.page.went, []);
  });

  it('keeps what is typed when it is closed, and shows a window on another page', async () => {
    await stage.open();
    await write(box(), 'Half a thought');
    await press(common.close);
    assert.equal(stage.shown.place, null);
    stage.own = [{ id: 3, state: 'working' }];
    await act(async () => stage.shown.open({ issue: { ...issue, id: 8 }, sessionId: 3 }));
    await settle();
    assert.equal(stage.shown.place, 'window');
    assert.equal(box().value, 'Half a thought');
  });

  it('goes back beside its issue from another page without connecting again', async () => {
    await stage.render();
    await act(async () => stage.shown.open({ issue, sessionId: 3 }));
    await settle();
    await write(box(), 'Half a thought');
    const typed = box();
    await press(labby.window.dock);
    assert.deepEqual(stage.page.went, [issue.path]);
    assert.equal(stage.shown.place, 'window');
    let leave = () => {};
    await act(async () => void (leave = stage.shown.context.showIssue(issue)));
    await settle();
    assert.equal(stage.shown.place, 'beside');
    assert.equal(box(), typed);
    assert.equal(stage.streams.length, 1);
    await act(async () => leave());
    assert.equal(stage.shown.place, null);
  });

  it('pops out in its place at once, so the focus stays', async () => {
    await stage.open();
    box().focus();
    let hidden = false;
    const seen = new MutationObserver(() => {
      hidden ||= document.querySelector('section')?.style.display === 'none';
    });
    seen.observe(document.body, { subtree: true, attributes: true, childList: true });
    await act(async () => findButton(labby.window.popOut)!.click());
    seen.disconnect();
    assert.equal(hidden, false);
    assert.equal(document.activeElement, box());
  });

  it('moves in one view transition where the browser has them, and at once with less motion', async () => {
    let transitions = 0;
    Object.assign(document, {
      startViewTransition(change: () => void) {
        transitions++;
        // The browser makes the change after it took a picture of the page.
        setTimeout(change);
        return { ready: Promise.reject(new Error('Cut short')) };
      },
    });
    await stage.open();
    await write(box(), 'Mind the footer');
    const typed = box();
    typed.focus();
    transitions = 0;
    await press(labby.window.popOut);
    assert.equal(transitions, 1);
    assert.equal(stage.shown.place, 'window');
    assert.equal(document.activeElement, typed);
    assert.equal(typed.value, 'Mind the footer');
    assert.equal(stage.streams.length, 1);

    const asked: string[] = [];
    Object.assign(window, {
      matchMedia: (query: string) => {
        asked.push(query);
        const matches = query === '(prefers-reduced-motion: reduce)';
        return { matches, addEventListener() {}, removeEventListener() {} };
      },
    });
    await act(async () => findButton(labby.window.dock)!.click());
    assert.equal(stage.shown.place, 'beside');
    assert.equal(transitions, 1);
    assert.ok(asked.includes('(prefers-reduced-motion: reduce)'));
  });

  it('is lit by what the agent does, and so is the round button', async () => {
    const light = () => document.querySelector('[data-live]')?.getAttribute('data-live');
    await stage.open();
    assert.equal(light(), 'work');
    await stage.show({ state: 'waiting', waits: [push] });
    assert.equal(light(), 'need');
    await stage.show({ state: 'idle', turns: [{ ...session.turns[0], state: 'failed' }] });
    assert.equal(light(), 'fail');
    stage.own = [
      { id: 3, state: 'working' },
      { id: 4, state: 'waiting' },
    ];
    await stage.page.refresh();
    await press(common.close);
    assert.equal(light(), 'need');
  });

  it('leaves the page its room, and is resized from the width it has', async () => {
    localStorage.setItem('agentSession:width', '760');
    window.innerWidth = 1200;
    await stage.open();
    assert.equal(stage.shown.width, 'min(760px, max(620px, 100vw - 480px))');
    await act(async () => stage.shown.widen(-20));
    assert.match(stage.shown.width, /^min\(700px/);
  });

  it('takes the focus when it is opened, and gives it back to the round button', async () => {
    stage.own = [{ id: 3, state: 'working' }];
    await stage.render();
    const button = document.querySelector('button')!;
    button.focus();
    await press(button.getAttribute('aria-label')!);
    const frame = document.querySelector('section')!;
    assert.equal(document.activeElement, frame);
    findButton(labby.window.shrink)!.focus();
    await press(labby.window.shrink);
    assert.equal(document.activeElement, document.querySelector('button'));
  });

  it('closes when the session is taken off the issue', async () => {
    await stage.open();
    stage.rows = [];
    await stage.page.refresh();
    assert.equal(stage.shown.place, null);
  });

  it('opens the same session in VML, and says so when nothing opened', async () => {
    await stage.open();
    const { toast } = await import('sonner');
    const told: unknown[] = [];
    const had = toast.error;
    toast.error = ((text: unknown) => told.push(text)) as typeof toast.error;
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const link = document.querySelector<HTMLAnchorElement>(
        `a[aria-label="${labby.openIn.sessionVml}"]`,
      )!;
      assert.equal(link.href, `vml://chats/${uuid(3)}`);
      const pressLink = () => act(async () => link.click());
      await pressLink();
      window.dispatchEvent(new window.Event('blur'));
      mock.timers.tick(5000);
      assert.deepEqual(told, []);
      await pressLink();
      mock.timers.tick(5000);
      assert.deepEqual(told, [labby.openIn.noVml]);
    } finally {
      mock.timers.reset();
      toast.error = had;
    }
    assert.deepEqual(stage.posts, []);
  });

  it('switches to a session on another machine', async () => {
    stage.own = [
      { id: 3, state: 'working' },
      { id: 4, state: 'working', machine: 'desktop' },
    ];
    await stage.open();
    await openMenu(labby.window.switch);
    const [other, move, ...more] = document.querySelectorAll<HTMLElement>('[role=menuitem]');
    assert.equal(move.textContent, labby.move.open);
    assert.equal(more.length, 0);
    assert.match(other.textContent ?? '', /Session 4.*MKT-1 · Claude · desktop/);
    await act(async () => other.click());
    await settle();
    assert.equal(stage.shown.target?.sessionId, 4);
    assert.equal(stage.shown.place, 'beside');
  });

  it('moves to another machine, and says why when it cannot', async () => {
    stage.own = [{ id: 3, state: 'done', machine: '' }];
    stage.api['/labby/machines'] = () =>
      Response.json([
        { name: '', label: 'labby', connected: true },
        { name: 'desktop', label: 'desktop', connected: true },
        { name: 'attic', label: 'attic', connected: false },
      ]);
    stage.api['/labby/sessions/3/move'] = () =>
      Response.json({ error: 'the session has a turn that is running' }, { status: 400 });
    await stage.open();
    await openMenu(labby.window.switch);
    await pressItem(labby.move.open);
    assert.ok(findButton('Machine: desktop'), 'the one that is there is picked');
    await press(labby.move.submit);
    assert.deepEqual(stage.posts.at(-1), {
      path: '/labby/sessions/3/move',
      body: { machine: 'desktop', folder: null },
    });
    assert.match(pageText(), /the session has a turn that is running/);
    // Moved meanwhile, as by a move whose answer was lost: a second press would take it back.
    stage.own = [{ id: 3, state: 'done', machine: 'desktop' }];
    await stage.page.refresh();
    assert.doesNotMatch(pageText(), new RegExp(labby.move.title));
  });

  it('asks for the account when the other machine does not have the one of the session', async () => {
    stage.own = [{ id: 3, state: 'done', machine: '' }];
    const machines = ['', 'desktop'].map((name) => ({ name, label: name, connected: true }));
    stage.api['/labby/machines'] = () => Response.json(machines);
    const refusal = {
      error: 'nothing moved: desktop does not have the account `work`',
      code: 'LABBY_MOVE_ACCOUNT',
      provider: 'claude',
      choices: [
        { id: 'h', label: 'home', about: 'At its limit until Dec 30, 14:00 UTC' },
        { id: 's', label: 'spare' },
      ],
    };
    stage.api['/labby/sessions/3/move'] = () => Response.json(refusal, { status: 409 });
    await stage.open();
    await openMenu(labby.window.switch);
    await pressItem(labby.move.open);
    await press(labby.move.submit);
    assert.match(pageText(), /nothing moved: desktop/);
    assert.equal(findButton(labby.move.submit)!.disabled, true, 'nobody picks for the person');
    await openMenu(`${labby.move.account}: ${labby.move.pickAccount}`);
    const items = [...document.querySelectorAll('[role=menuitem]')].map((item) => item.textContent);
    assert.deepEqual(items, ['homeAt its limit until Dec 30, 14:00 UTC', 'spare']);
    await pressItem('spare');
    await press(labby.move.submit);
    const body = { machine: 'desktop', folder: null, accounts: { claude: 's' } };
    assert.deepEqual(stage.posts.at(-1), { path: '/labby/sessions/3/move', body });
  });

  it('goes on once after a turn that failed, however often it is pressed', async () => {
    const [turn] = session.turns;
    await stage.open({ state: 'idle', turns: [{ ...turn, state: 'failed' }] });
    const goOn = findButton(labby.trouble.goOn)!;
    await act(async () => goOn.click());
    await settle();
    await act(async () => goOn.click());
    await settle();
    assert.equal(stage.posts.length, 1);
    assert.equal(stage.posts[0].path, '/labby/sessions/3/messages');
  });

  it('offers another start only to a person who may start an agent', async () => {
    await stage.open({ state: 'failed', error: 'No such folder' });
    assert.ok(findButton(labby.trouble.again));
    await act(async () => stage.shown.open({ issue: { ...issue, canStart: false }, sessionId: 3 }));
    assert.ok(findButton(labby.trouble.again), 'the issue on the screen says it');
  });

  it('does not offer it to others', async () => {
    await stage.render();
    const readOnly = { ...issue, canStart: false };
    await act(async () => stage.shown.open({ issue: readOnly, sessionId: 3 }));
    await settle();
    await stage.show({ state: 'failed', error: 'No such folder' });
    assert.match(pageText(), /No such folder/);
    assert.equal(findButton(labby.trouble.again), undefined);
  });

  it('writes to the agent, and stops it', async () => {
    await stage.open();
    await write(box(), 'Mind the footer');
    await press(labby.composer.send);
    assert.deepEqual(stage.posts, [
      { path: '/labby/sessions/3/messages', body: { text: 'Mind the footer' } },
    ]);
    assert.equal(box().value, '');
    await press('Stop Claude');
    assert.equal(stage.posts[1].path, '/labby/sessions/3/stop');
  });

  it('shows all a step was given, and allows it once', async () => {
    await stage.open({ state: 'waiting', waits: [push] });
    assert.equal(document.querySelector('section pre')?.textContent, 'git push');
    assert.match(pageText(), /It runs on laptop, in \/srv\/app/);
    await press(labby.ask.allow);
    assert.deepEqual(stage.posts, [
      {
        path: '/labby/sessions/3/approvals',
        body: {
          chat: 'ahp-chat:/a',
          turnId: 't1',
          toolCallId: 'call-1',
          forResult: false,
          approved: true,
        },
      },
    ]);
  });

  it('refuses the step when it is told what to do instead', async () => {
    await stage.open({ state: 'waiting', waits: [push] });
    await write(box(), 'Use the fixtures');
    await press(labby.composer.refuseAndSend);
    assert.deepEqual(
      stage.posts.map(({ path, body }) => [
        path.split('/').at(-1),
        (body as { approved?: boolean }).approved,
      ]),
      [
        ['approvals', false],
        ['messages', undefined],
      ],
    );
  });

  it('answers a question with one press, or in own words', async () => {
    await stage.open({ state: 'waiting', waits: [ask] });
    await press('Always');
    await stage.show({ state: 'waiting', waits: [{ ...ask, requestId: 'r2' }] });
    await write(box(), 'After a minute');
    await press(labby.composer.send);
    assert.deepEqual(
      stage.posts.map(({ body }) => (body as { answers: object }).answers),
      [
        { q: { state: 'submitted', value: { kind: 'selected', value: 'always' } } },
        { q: { state: 'skipped', freeformValues: ['After a minute'] } },
      ],
    );
  });

  it('says that the sign-in ended, and takes no message then', async () => {
    await stage.open();
    await stage.streams[0].push({
      type: 'offline',
      error: 'No',
      code: 'LABBY_SIGN_IN',
      final: true,
    });
    assert.match(pageText(), /Your sign-in to Labby has ended/);
    assert.equal(box().disabled, true);
  });
});

describe('the round button', () => {
  it('stands beside the panel at the end edge', async () => {
    stage.own = [{ id: 3, state: 'working' }];
    await stage.render({ offset: 400 });
    assert.match(document.querySelector('button')!.getAttribute('style') ?? '', /400px/);
  });

  it('starts an agent on an issue without a session', async () => {
    await stage.render();
    assert.equal(document.querySelector('button'), null);
    await act(async () => void stage.shown.context.showIssue(issue));
    await press('Start agent on MKT-1');
    assert.deepEqual(stage.shown.target, { issue, sessionId: null });
  });

  it('says that the one session needs the person, and opens it from any page', async () => {
    stage.own = [{ id: 3, state: 'waiting' }];
    await stage.render();
    await press('Open the session of Claude: Needs you. Needs you');
    assert.equal(stage.shown.target?.sessionId, 3);
    assert.equal(stage.shown.place, 'window');
  });

  it('counts the ones that need the person among several', async () => {
    stage.own = [
      { id: 3, state: 'done' },
      { id: 4, state: 'waiting' },
    ];
    await stage.render();
    assert.ok(findButton('Your sessions. 1 needs you'));
  });
});
