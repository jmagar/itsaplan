import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { noContent } from '#shared/http';
import { errors } from '#shared/responses';
import { RoamAccountResponse, RoamLinkCompleteBody, RoamLinkStartBody } from './model';
import { completeRoamLink, getRoamAccounts, startRoamLink, unlinkRoam } from './service';

// The session user's own Roam connections, one per Roam their projects send to. Every route
// is self-scoped. The API client itself is set up in god mode and per workspace.
export const roamRoutes = new Elysia({ name: 'roam', detail: { tags: ['Roam'] } })
  .use(authContext)

  .get('/roam/accounts', ({ user }) => getRoamAccounts(requireUser(user).id), {
    response: { 200: t.Array(RoamAccountResponse), ...errors(401) },
    detail: {
      summary: 'List connected Roam accounts',
      description:
        "The Roams the session user's projects send to and those the user is connected to, with their account in each.",
    },
  })

  .post(
    '/roam/accounts/:roamId/link',
    async ({ params, body, user }) => {
      await startRoamLink(requireUser(user).id, params.roamId, body.email);
      return noContent();
    },
    {
      body: RoamLinkStartBody,
      response: { 204: t.Void(), ...errors(400, 401, 404, 429) },
      detail: {
        summary: 'Start connecting a Roam account',
        description:
          'The bot sends the member of the Roam with this email a direct message with the link that completes the connection.',
      },
    },
  )

  .delete(
    '/roam/accounts/:roamId',
    async ({ params, user }) => {
      await unlinkRoam(requireUser(user).id, params.roamId);
      return noContent();
    },
    {
      response: { 204: t.Void(), ...errors(401) },
      detail: { summary: 'Disconnect a Roam account' },
    },
  )

  .post(
    '/roam/accounts/complete',
    async ({ user, body }) => {
      await completeRoamLink(requireUser(user).id, body.code);
      return noContent();
    },
    {
      body: RoamLinkCompleteBody,
      response: { 204: t.Void(), ...errors(400, 401, 404, 409) },
      detail: {
        summary: 'Complete connecting a Roam account',
        description: 'Takes the code of the link the bot sent.',
      },
    },
  );
