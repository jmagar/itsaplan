import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, roamLinkRequest } from '@repo/db';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The instance's API client is set up in god mode, a workspace may send through its own, and
// a member connects their Roam account by opening the link its bot sends them. Roam is
// answered by a stub: token.info names the Roam a key belongs to, user.info finds a member by
// email, and chat.post keeps the message.

const realFetch = globalThis.fetch;
const API = 'https://api.ro.am/v1/';
const SCOPES = ['chat:send_message', 'user:read', 'user:read.email'];

let roam: {
  // The answer of token.info for each key.
  keys: Record<string, Record<string, unknown>>;
  members: Record<string, { id: string; name: string }>;
  posted: { userIds: string[]; text: string }[];
  postStatus: number;
  asked: string[];
};

const client = (id: string, name: string, more: object = {}) => ({
  ok: true,
  user: { id: 'bot', name: 'Plan' },
  clientId: 'c1',
  scopes: SCOPES,
  roam: { id, name },
  ...more,
});

beforeEach(async () => {
  await resetDb();
  roam = {
    keys: {
      'rmk-instance': client('R1', 'Acme'),
      'rmk-own': client('R2', 'Acme Labs'),
      'rmk-person': client('R1', 'Acme', { bot: { id: 'b', name: "Ann's bot" } }),
      'rmk-narrow': client('R1', 'Acme', { scopes: ['chat:write', 'user:read'] }),
    },
    members: { 'ann@acme.test': { id: 'U1', name: 'Ann' } },
    posted: [],
    postStatus: 200,
    asked: [],
  };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith(API)) return realFetch(input, init);
    const url = new URL(String(input));
    const method = url.pathname.slice('/v1/'.length);
    roam.asked.push(method);
    const key = new Headers(init?.headers).get('authorization')!.slice('Bearer '.length);
    const info = roam.keys[key];
    if (!info) return Response.json({ ok: false, error: 'invalid_token' }, { status: 401 });
    if (method === 'token.info') return Response.json(info);
    if (method === 'user.info') {
      const member = roam.members[url.searchParams.get('email')!];
      return member
        ? Response.json({ ok: true, type: 'user', ...member })
        : Response.json({ ok: false, error: 'user_not_found' }, { status: 404 });
    }
    if (roam.postStatus !== 200) {
      return Response.json({ ok: false, error: 'internal_error' }, { status: roam.postStatus });
    }
    roam.posted.push(JSON.parse(String(init?.body)));
    return Response.json({ ok: true, chatId: 'D1', timestamp: 1 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

async function setup() {
  const god = await signUpTestUser();
  const api = authedApi(god.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const workspaces = await api.workspaces.get();
  const workspaceId = workspaces.data!.find((w) => w.role === 'owner')!.id;
  return { api, workspaceId };
}

// Another member of the project.
async function joined(api: Api): Promise<Api> {
  const member = await signUpTestUser();
  const memberApi = authedApi(member.cookie);
  const invite = await api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: member.email, role: 'member' });
  await memberApi.invites({ token: invite.data!.token }).accept.post();
  return memberApi;
}

const instance = (api: Api) => api.god['roam-settings'];
const turnOn = (api: Api) => instance(api).put({ enabled: true, apiKey: 'rmk-instance' });
const accounts = async (api: Api) => (await api.roam.accounts.get()).data!;
const acme = (api: Api) => api.roam.accounts({ roamId: 'R1' });
const ask = (api: Api, email = 'ann@acme.test') => acme(api).link.post({ email });

// The code of the link in the last message the bot sent.
function sentCode(): string {
  const link = /\((\S+\/roam\/connect\?code=\S+)\)/.exec(roam.posted.at(-1)!.text)![1]!;
  return new URL(link).searchParams.get('code')!;
}

const open = (api: Api, code: string) => api.roam.accounts.complete.post({ code });

describe('roam', () => {
  describe('instance API client', () => {
    it('is refused without a key, or for a key Roam does not take', async () => {
      const { api } = await setup();

      expect((await instance(api).put({ enabled: true })).status).toBe(400);
      const wrong = await instance(api).put({ enabled: true, apiKey: 'rmk-wrong' });
      expect(wrong.status).toBe(400);
      expect(wrong.error?.value).toMatchObject({
        error: 'Roam does not accept this API key. Copy it again from Roam',
      });

      expect((await instance(api).get()).data).toEqual({
        enabled: false,
        hasApiKey: false,
        roamName: '',
      });
    });

    it('refuses a personal access token, and names the scopes a key lacks', async () => {
      const { api } = await setup();

      const person = await instance(api).put({ apiKey: 'rmk-person' });
      const narrow = await instance(api).put({ apiKey: 'rmk-narrow' });

      expect(person.status).toBe(400);
      expect(person.error?.value).toMatchObject({
        error: expect.stringContaining('This is a personal access token'),
      });
      expect(narrow.status).toBe(400);
      expect(narrow.error?.value).toMatchObject({
        error: 'Add these scopes to the API client in Roam: user:read.email',
      });
    });

    it('names the Roam of the key and asks Roam only when the key changes', async () => {
      const { api } = await setup();

      const saved = await turnOn(api);
      await instance(api).put({ enabled: false });

      expect(saved.data).toEqual({ enabled: true, hasApiKey: true, roamName: 'Acme' });
      expect((await instance(api).get()).data).toMatchObject({ enabled: false, roamName: 'Acme' });
      expect(roam.asked).toEqual(['token.info']);
    });

    it('is not reachable for someone who is not god', async () => {
      await setup();
      const other = authedApi((await signUpTestUser()).cookie);

      expect((await instance(other).get()).status).toBe(403);
      expect((await turnOn(other)).status).toBe(403);
    });
  });

  describe('workspace API client', () => {
    it('sends through the instance one until the owner sets one of its own', async () => {
      const { api, workspaceId } = await setup();
      await turnOn(api);
      const settings = api.workspaces({ workspaceId })['roam-settings'];

      expect((await settings.get()).data).toEqual({
        enabled: true,
        own: false,
        hasApiKey: false,
        roamName: '',
        instanceRoamName: 'Acme',
      });
      expect(await accounts(api)).toEqual([
        { roamId: 'R1', roamName: 'Acme', available: true, link: null },
      ]);

      expect((await settings.put({ enabled: true, own: true })).status).toBe(400);
      const own = await settings.put({ enabled: true, own: true, apiKey: 'rmk-own' });
      expect(own.data).toMatchObject({ own: true, roamName: 'Acme Labs' });
      expect(await accounts(api)).toEqual([
        { roamId: 'R2', roamName: 'Acme Labs', available: true, link: null },
      ]);
      expect((await ask(api)).status).toBe(404);

      await settings.put({ enabled: false, own: true });
      expect(await accounts(api)).toEqual([]);
    });

    it('is the owner’s alone', async () => {
      const { workspaceId } = await setup();
      const other = authedApi((await signUpTestUser()).cookie);
      const settings = other.workspaces({ workspaceId })['roam-settings'];

      expect((await settings.get()).status).toBe(404);
      expect((await settings.put({ enabled: false, own: false })).status).toBe(404);
    });
  });

  describe('account', () => {
    it('connects the account that got the link, and disconnects it', async () => {
      const { api } = await setup();
      await turnOn(api);

      expect((await ask(api)).status).toBe(204);
      expect(roam.posted).toMatchObject([{ userIds: ['U1'] }]);
      expect(roam.posted[0]!.text).toContain(`(${process.env.APP_URL}/roam/connect?code=`);
      expect(await accounts(api)).toMatchObject([{ link: null }]);

      expect((await open(api, sentCode())).status).toBe(204);
      expect(await accounts(api)).toMatchObject([
        { roamId: 'R1', roamName: 'Acme', available: true, link: { name: 'Ann' } },
      ]);

      expect((await acme(api).delete()).status).toBe(204);
      expect(await accounts(api)).toMatchObject([{ link: null }]);
    });

    it('sends nothing for an email that is not a member, or not an email', async () => {
      const { api } = await setup();
      await turnOn(api);

      const unknown = await ask(api, 'nobody@acme.test');

      expect(unknown.status).toBe(404);
      expect(unknown.error?.value).toMatchObject({
        error: 'No member of the Acme Roam has this email',
      });
      expect((await ask(api, 'ann')).status).toBe(400);
      // The lookup counts against the pause between links too.
      expect((await ask(api)).status).toBe(429);
      expect(roam.posted).toEqual([]);
    });

    it('sends one link at a time, and lets the user ask again after a failed send', async () => {
      const { api } = await setup();
      await turnOn(api);

      roam.postStatus = 403;
      expect((await ask(api)).status).toBe(400);
      roam.postStatus = 200;
      expect((await ask(api)).status).toBe(204);
      const first = sentCode();
      expect((await ask(api)).status).toBe(429);
      expect(roam.posted).toHaveLength(1);

      // A request older than the pause cannot be produced through the API without waiting.
      await db.update(roamLinkRequest).set({ expiresAt: new Date(Date.now() + 14 * 60_000) });
      expect((await ask(api)).status).toBe(204);
      expect((await open(api, first)).status).toBe(404);
      expect((await open(api, sentCode())).status).toBe(204);
    });

    it('keeps a link whose message Roam did not confirm, as it may have arrived', async () => {
      const { api } = await setup();
      await turnOn(api);

      roam.postStatus = 503;
      expect((await ask(api)).status).toBe(400);

      const [request] = await db.select().from(roamLinkRequest);
      expect((await open(api, request!.code)).status).toBe(204);
    });

    it('sends a member of Roam one link at a time, whoever asks', async () => {
      const { api } = await setup();
      await turnOn(api);
      const memberApi = await joined(api);

      expect((await ask(api)).status).toBe(204);
      expect((await ask(memberApi)).status).toBe(429);
      expect(roam.posted).toHaveLength(1);
    });

    it('shows the name of who asked as one line, with no mention, markup or web address', async () => {
      const god = await signUpTestUser({ name: '<!channel>\n\n[x](https://a.test) www.b.test' });
      const api = authedApi(god.cookie);
      await createProject(api, { key: 'MKT', name: 'Marketing' });
      await turnOn(api);

      await ask(api);

      expect(roam.posted[0]!.text).not.toContain('<!channel');
      expect(roam.posted[0]!.text).not.toContain('[x](');
      expect(roam.posted[0]!.text).not.toContain('https://a');
      expect(roam.posted[0]!.text).not.toContain('www.b');
      expect(roam.posted[0]!.text!.split('\n\n')).toHaveLength(3);
    });

    it('refuses a link asked for by someone else, or opened twice', async () => {
      const { api } = await setup();
      await turnOn(api);
      await ask(api);
      const code = sentCode();
      const stranger = authedApi((await signUpTestUser()).cookie);

      expect((await open(stranger, code)).status).toBe(404);
      expect((await open(api, code)).status).toBe(204);
      expect((await open(api, code)).status).toBe(404);
    });

    it('refuses a link opened after it expired', async () => {
      const { api } = await setup();
      await turnOn(api);
      await ask(api);
      // An expired request cannot be produced through the API without waiting 15 minutes.
      await db.update(roamLinkRequest).set({ expiresAt: new Date(Date.now() - 1000) });

      expect((await open(api, sentCode())).status).toBe(400);
      expect(await accounts(api)).toMatchObject([{ link: null }]);
    });

    it('lists a connection no project uses any more, until it is disconnected', async () => {
      const { api, workspaceId } = await setup();
      await turnOn(api);
      await ask(api);
      await open(api, sentCode());

      await api.workspaces({ workspaceId })['roam-settings'].put({ enabled: false, own: false });
      expect(await accounts(api)).toMatchObject([
        { roamId: 'R1', roamName: 'Acme', available: false, link: { name: 'Ann' } },
      ]);

      await acme(api).delete();
      expect(await accounts(api)).toEqual([]);
    });

    it('offers nothing to someone with no project that sends to Roam', async () => {
      const { api } = await setup();
      await turnOn(api);
      const other = authedApi((await signUpTestUser()).cookie);

      expect(await accounts(other)).toEqual([]);
      expect((await ask(other)).status).toBe(404);
      expect(roam.posted).toEqual([]);
    });

    it('leaves a Roam account with the user who connected it, until they disconnect it', async () => {
      const { api } = await setup();
      await turnOn(api);
      const memberApi = await joined(api);
      await ask(api);
      await open(api, sentCode());

      await ask(memberApi);
      expect((await open(memberApi, sentCode())).status).toBe(409);
      expect((await accounts(memberApi))[0]!.link).toBeNull();
      expect((await accounts(api))[0]!.link).not.toBeNull();
    });
  });
});
