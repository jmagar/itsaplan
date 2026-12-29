import { Elysia, t } from 'elysia';
import { getConnection, startConnection } from '@repo/labby';
import { requireBrowserSession, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { noContent } from '#shared/http';
import { errors } from '#shared/responses';
import {
  completeConnectionBody,
  ConnectionResponse,
  LabbyConnectionResponse,
  startConnectionBody,
  StartConnectionResponse,
} from './model';
import { completeConnection, removeConnection } from './service';

// The caller's sign-in to their own Labby, the gateway to their tools and coding agents. It can
// start programs on the person's machines, so every route takes a browser session: an agent
// holding a key of theirs could otherwise reach them.
export const labbyRoutes = new Elysia({ name: 'labby', detail: { tags: ['Labby'] } })
  .use(authContext)
  .onBeforeHandle(({ request }) => {
    requireBrowserSession(request, 'Labby is used from a browser session');
  })

  .get(
    '/labby/connection',
    async ({ user }) => ({ connection: await getConnection(requireUser(user).id) }),
    {
      response: { 200: ConnectionResponse, ...errors(401, 403) },
      detail: { summary: "Get the caller's Labby connection" },
    },
  )

  .post('/labby/connection', ({ user, body }) => startConnection(requireUser(user).id, body.url), {
    body: startConnectionBody,
    response: { 200: StartConnectionResponse, ...errors(400, 401, 403, 502) },
    detail: {
      summary: 'Start signing in to a Labby',
      description:
        'Returns the address where the person signs in. Labby sends them back to the web app, ' +
        'which finishes the sign-in with the answer.',
    },
  })

  .post(
    '/labby/connection/complete',
    ({ user, body }) => completeConnection(requireUser(user).id, body),
    {
      body: completeConnectionBody,
      response: { 200: LabbyConnectionResponse, ...errors(400, 401, 403, 502) },
      detail: { summary: 'Finish signing in to a Labby' },
    },
  )

  .delete(
    '/labby/connection',
    async ({ user }) => {
      await removeConnection(requireUser(user).id);
      return noContent();
    },
    {
      response: { 204: t.Void(), ...errors(401, 403) },
      detail: { summary: "Forget the caller's Labby connection" },
    },
  );
