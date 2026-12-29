import { Elysia, t } from 'elysia';
import { requireBrowserSession, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { noContent } from '#shared/http';
import { errors } from '#shared/responses';
import { RoamAccountResponse } from './model';
import { connectRoamAccount, getRoamAccount, hasRoamBot } from './service';

// The caller's Roam account, reached through their own Labby (/labby/connection). Forgetting
// that connection disconnects it.
export const roamRoutes = new Elysia({ name: 'roam', detail: { tags: ['Roam'] } })
  .use(authContext)

  .get(
    '/roam/account',
    async ({ user }) => {
      const { id } = requireUser(user);
      const [account, hasBot] = await Promise.all([getRoamAccount(id), hasRoamBot(id)]);
      return { account, hasBot };
    },
    {
      response: { 200: RoamAccountResponse, ...errors(401) },
      detail: { summary: "Get the caller's Roam account" },
    },
  )

  .post(
    '/roam/account',
    async ({ user, request }) => {
      requireBrowserSession(request, 'Labby is used from a browser session');
      await connectRoamAccount(requireUser(user).id);
      return noContent();
    },
    {
      response: { 204: t.Void(), ...errors(400, 401, 403, 409, 502) },
      detail: {
        summary: 'Connect the Roam account of your Labby',
        description:
          'Connects the Roam account that the "roam" server of the caller\'s Labby is signed in ' +
          'to. What the caller does is then sent in Roam from their own bot, and their replies ' +
          'there become comments.',
      },
    },
  );
