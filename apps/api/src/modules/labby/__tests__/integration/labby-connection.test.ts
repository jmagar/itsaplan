import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { auth } from '@repo/auth';
import { db, labbyConnection } from '@repo/db';
import { apiKeyApi, authedApi, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { StubLabby } from '#tests/helpers/labby';

// The stand-in listens on localhost, which the SSRF guard refuses under NODE_ENV=test, so
// each case runs as development, as the invocation tests do.
describe('labby connection', () => {
  const nodeEnv = process.env.NODE_ENV;
  let labby: StubLabby;
  let me: Api;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    labby = new StubLabby();
    me = authedApi((await signUpTestUser()).cookie);
  });

  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv;
    await labby.stop();
  });

  async function connect(api: Api = me) {
    const started = await api.labby.connection.post({ url: labby.url });
    expect(started.status).toBe(200);
    return api.labby.connection.complete.post(labby.approve(started.data!.authorizeUrl));
  }

  it('signs in to Labby and shows the connection, without its tokens', async () => {
    expect((await me.labby.connection.get()).data).toEqual({ connection: null });

    const started = await me.labby.connection.post({ url: `${labby.url}/mcp` });
    const authorize = new URL(started.data!.authorizeUrl);
    expect(authorize.origin).toBe(labby.url);
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: 'http://localhost:3001/account/labby',
      code_challenge_method: 'S256',
      scope: 'lab:read lab:admin',
      resource: `${labby.url}/mcp`,
    });
    // Nothing is connected until the person comes back.
    expect((await me.labby.connection.get()).data).toEqual({ connection: null });

    const done = await me.labby.connection.complete.post(labby.approve(authorize.href));
    expect(done.status).toBe(200);
    const shown = await me.labby.connection.get();
    expect(shown.data).toMatchObject({ connection: { url: labby.url, error: null } });
    expect(JSON.stringify(shown.data)).not.toContain('access-');

    const [row] = await db.select().from(labbyConnection);
    expect(JSON.stringify(row)).not.toContain('access-');
  });

  it('takes an answer only from the person who started, once, and with their state', async () => {
    const started = await me.labby.connection.post({ url: labby.url });
    const answer = labby.approve(started.data!.authorizeUrl);

    const other = authedApi((await signUpTestUser()).cookie);
    expect((await other.labby.connection.complete.post(answer)).status).toBe(400);
    expect((await me.labby.connection.complete.post({ ...answer, state: 'made-up' })).status).toBe(
      400,
    );
    expect(
      (await me.labby.connection.complete.post({ ...answer, iss: 'https://other.example' })).status,
    ).toBe(400);
    expect((await me.labby.connection.complete.post(answer)).status).toBe(200);
    expect((await me.labby.connection.complete.post(answer)).status).toBe(400);
  });

  it('says what is missing when the person is no administrator there', async () => {
    labby.scope = 'lab:read lab';
    const done = await connect();
    expect(done.status).toBe(403);
    expect(done.error!.value).toMatchObject({ code: 'LABBY_NOT_ADMIN' });
    expect((await me.labby.connection.get()).data).toEqual({ connection: null });
  });

  it('names the setting to change when Labby refuses the way back', async () => {
    labby.refuseRegistration = true;
    const started = await me.labby.connection.post({ url: labby.url });
    expect(started.status).toBe(400);
    expect(started.error!.value).toMatchObject({
      code: 'LABBY_REDIRECT_REFUSED',
      error: expect.stringContaining('LABBY_AUTH_ALLOWED_REDIRECT_URIS'),
    });
  });

  it('refuses an address that is no Labby, or has more than one', async () => {
    const plain = Bun.serve({ port: 0, fetch: () => new Response('hi') });
    const url = `http://127.0.0.1:${plain.port}`;
    expect((await me.labby.connection.post({ url })).status).toBe(400);
    expect((await me.labby.connection.post({ url: 'not a url' })).status).toBe(400);
    expect((await me.labby.connection.post({ url: `${labby.url}/x?y=1` })).status).toBe(400);
    await plain.stop(true);
  });

  it('keeps a working connection while a new sign-in is open', async () => {
    await connect();
    await me.labby.connection.post({ url: labby.url });
    expect((await me.labby.connection.get()).data).toMatchObject({
      connection: { url: labby.url },
    });
  });

  it('forgets the connection', async () => {
    await connect();
    expect((await me.labby.connection.delete()).status).toBe(204);
    expect((await me.labby.connection.get()).data).toEqual({ connection: null });
  });

  it('is not for an API key', async () => {
    const user = await signUpTestUser();
    const { key } = await auth.api.createApiKey({ body: { userId: user.userId, name: 'ci' } });
    const byKey = apiKeyApi(key);
    expect((await byKey.labby.connection.post({ url: labby.url })).status).toBe(403);
  });
});
