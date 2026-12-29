import { Elysia, t } from 'elysia';
import { requireBrowserSession, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { entityGuard } from '#shared/guards';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import { getIssue, getIssueProjectId } from '#modules/issues/service';
import { getProjectById } from '#modules/projects/service';
import { batchBody, issueParams, IssueQaResponse } from './model';
import { issueQa, joinBatch, keepForNextBatch, leaveNextBatch, startQa } from './service';

async function subject(issueId: number, projectId: number) {
  const [issue, project] = await Promise.all([getIssue(issueId), getProjectById(projectId)]);
  if (!issue || !project) throw new HttpError(404, 'Issue not found');
  return { issue, project };
}

const vmlErrors = { ...commonErrors, ...errors(409, 502) };

// The QA of an issue in the caller's own VML, a server of their Labby. It starts agents on their
// machine, so every route takes a browser session, as those of their sessions do.
export const vmlRoutes = new Elysia({ name: 'vml', detail: { tags: ['VML'] } })
  .use(authContext)
  .macro({
    workItem: entityGuard('work_items', 'Issue not found', (params) =>
      getIssueProjectId(Number(params.issueId)),
    ),
  })
  .onBeforeHandle(({ request }) => {
    requireBrowserSession(request, 'VML is used from a browser session');
  })

  .get(
    '/issues/:issueId/qa',
    async ({ user, params, projectId }) => {
      const { issue, project } = await subject(params.issueId, projectId);
      return issueQa(requireUser(user).id, issue, project);
    },
    {
      workItem: 'read',
      params: issueParams,
      response: { 200: IssueQaResponse, ...vmlErrors },
      detail: { summary: "Say how the caller's QA of an issue stands in their VML" },
    },
  )

  .post(
    '/issues/:issueId/qa/start',
    async ({ user, params, projectId }) => {
      const { issue, project } = await subject(params.issueId, projectId);
      await startQa(requireUser(user).id, issue, project);
      return noContent();
    },
    {
      workItem: 'edit',
      params: issueParams,
      response: { 204: t.Void(), ...vmlErrors },
      detail: {
        summary: 'Start the QA of an issue in VML',
        description:
          "Starts a QA batch in the caller's VML, which claims the issue for them. An issue that " +
          'waits for the next batch starts together with the others that do.',
      },
    },
  )

  .put(
    '/issues/:issueId/qa/batch',
    async ({ user, params, projectId, body }) => {
      const { issue, project } = await subject(params.issueId, projectId);
      const userId = requireUser(user).id;
      if (body.session === null) await keepForNextBatch(userId, issue, project);
      else await joinBatch(userId, issue, project, body.session);
      return noContent();
    },
    {
      workItem: 'edit',
      params: issueParams,
      body: batchBody,
      response: { 204: t.Void(), ...vmlErrors },
      detail: { summary: 'Add an issue to a QA batch, or keep it for the next one' },
    },
  )

  .delete(
    '/issues/:issueId/qa/batch',
    async ({ user, params }) => {
      await leaveNextBatch(requireUser(user).id, params.issueId);
      return noContent();
    },
    {
      workItem: 'read',
      params: issueParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Take an issue out of the next QA batch' },
    },
  );
