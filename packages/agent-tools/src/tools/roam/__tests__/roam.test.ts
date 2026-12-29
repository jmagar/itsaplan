import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import { getTool } from '../../../registry';
import { roamAddReaction } from '../add-reaction';
import { roamFindUser } from '../find-user';
import { roamGetMessages } from '../get-messages';
import { roamListGroups } from '../list-groups';
import { roamSendMessage } from '../send-message';
import { verifyRoam } from '../verify';

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = { apiKey: 'rmk-test', defaultGroup: 'G0' };

function respond(body: unknown, init: ResponseInit = {}) {
  fetchSpy.mockResolvedValue(Response.json(body, init));
}

function lastCall() {
  const [url, init] = fetchSpy.mock.calls.at(-1)!;
  return { url: String(url), init: init as RequestInit & { headers: Record<string, string> } };
}

describe('roam', () => {
  afterEach(() => fetchSpy.mockClear());
  afterAll(() => fetchSpy.mockRestore());

  it('is registered with an API key', () => {
    const integration = getTool('roam_send_message')?.integration;
    expect(integration?.key).toBe('roam');
    expect(integration?.credentialSchema.find((f) => f.key === 'apiKey')?.type).toBe('secret');
  });

  it('posts to the default group with the key in the header', async () => {
    respond({ ok: true, chatId: 'D1', timestamp: 1798518432485000 });
    const result = await roamSendMessage.execute(credential, { text: '**Done**' });

    const { url, init } = lastCall();
    expect(url).toBe('https://api.ro.am/v1/chat.post');
    expect(init.headers).toMatchObject({
      authorization: 'Bearer rmk-test',
      'roam-version': '2026-12-11',
    });
    expect(JSON.parse(String(init.body))).toEqual({ groupId: 'G0', text: '**Done**', sync: true });
    expect(result).toEqual({ sent: true, chatId: 'D1', timestamp: 1798518432485000 });
  });

  it('writes to a member, or in the thread of a chat', async () => {
    respond({ ok: true });
    await roamSendMessage.execute(credential, { userId: 'U1', text: 'hi' });
    expect(JSON.parse(String(lastCall().init.body))).toEqual({
      userIds: ['U1'],
      text: 'hi',
      sync: true,
    });
    await roamSendMessage.execute(credential, { chatId: 'D1', text: 'ok', threadTimestamp: 5 });
    expect(JSON.parse(String(lastCall().init.body))).toEqual({
      chatId: 'D1',
      text: 'ok',
      threadTimestamp: 5,
      sync: true,
    });
  });

  it('refuses to send with no destination, or with two', async () => {
    await expect(roamSendMessage.execute({ apiKey: 'rmk-test' }, { text: 'hi' })).rejects.toThrow(
      'no default group configured',
    );
    await expect(
      roamSendMessage.execute(credential, { groupId: 'G1', userId: 'U1', text: 'hi' }),
    ).rejects.toThrow('Give only one of');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads messages with the arguments in the query string and maps the page', async () => {
    respond({
      ok: true,
      chatId: 'D1',
      messages: [{ timestamp: 7, userId: 'U1', userType: 'user', text: 'Start', replyCount: 2 }],
      nextCursor: 'next',
    });
    const result = await roamGetMessages.execute(credential, { groupId: 'G1' });

    expect(lastCall().url).toBe(
      'https://api.ro.am/v1/chat.history?groupId=G1&limit=20&ascending=false',
    );
    expect(result).toEqual({
      chatId: 'D1',
      messages: [
        {
          timestamp: 7,
          userId: 'U1',
          isBot: false,
          type: 'text',
          text: 'Start',
          threadTimestamp: null,
          replyCount: 2,
        },
      ],
      nextCursor: 'next',
    });
  });

  it('lists groups and finds a member', async () => {
    respond({
      ok: true,
      groups: [{ id: 'G1', name: 'Dev', type: 'standard', accessMode: 'private' }],
    });
    expect(await roamListGroups.execute(credential, { query: 'dev' })).toEqual({
      groups: [{ id: 'G1', name: 'Dev', description: null, isPrivate: true }],
      nextCursor: null,
    });
    expect(lastCall().url).toBe('https://api.ro.am/v1/group.list?query=dev&limit=50');

    respond({ ok: true, id: 'U1', type: 'user', name: 'Ann' });
    expect(await roamFindUser.execute(credential, { email: 'ann@acme.test' })).toEqual({
      id: 'U1',
      name: 'Ann',
      jobTitle: null,
    });
    expect(lastCall().url).toBe('https://api.ro.am/v1/user.info?email=ann%40acme.test');
  });

  it('reacts by the name of the emoji, without colons', async () => {
    respond({ ok: true });
    await roamAddReaction.execute(credential, { chatId: 'D1', timestamp: 7, emoji: ':heart:' });
    expect(JSON.parse(String(lastCall().init.body))).toEqual({
      chatId: 'D1',
      timestamp: 7,
      name: 'heart',
    });
  });

  it('turns an error code into what to do about it', async () => {
    respond({ ok: false, error: 'not_in_chat' }, { status: 403 });
    await expect(roamGetMessages.execute(credential, {})).rejects.toThrow(
      'Roam chat.history failed: not_in_chat. Add the bot to the group in Roam first.',
    );
    respond({ ok: false, error: 'missing_scope', needed: ['group:read'] }, { status: 403 });
    await expect(roamListGroups.execute(credential, {})).rejects.toThrow(
      'Add the group:read scope',
    );
    respond({}, { status: 429, headers: { 'retry-after': '10' } });
    await expect(roamSendMessage.execute(credential, { text: 'hi' })).rejects.toThrow(
      'Retry after 10 seconds',
    );
  });

  it('verifies a key with token.info', async () => {
    const signal = new AbortController().signal;
    respond({ ok: true });
    expect(await verifyRoam(credential, signal)).toBe('valid');
    respond({ ok: false, error: 'invalid_token' }, { status: 401 });
    expect(await verifyRoam(credential, signal)).toBe('rejected');
    respond({}, { status: 503 });
    expect(await verifyRoam(credential, signal)).toBe('unavailable');
  });
});
