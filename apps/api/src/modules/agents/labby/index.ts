import { Elysia, t } from 'elysia';
import { assertPermission, requireBrowserSession, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { entityGuard } from '#shared/guards';
import { noContent, sseResponse } from '#shared/http';
import { HttpError } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import { getIssue, getIssueProjectId } from '#modules/issues/service';
import { getProjectById, getProjectByRef } from '#modules/projects/service';
import { HostError, type LiveSession } from './host';
import { listMachines, withHost } from './hosts';
import { liveFrames } from './live';
import { moveSession, withSessionHost } from './moves';
import {
  answerBody,
  approvalBody,
  attachSessionBody,
  HostAgentsResponse,
  HostedSessionsResponse,
  HostSettingsResponse,
  issueParams,
  IssueSessionsResponse,
  machineQuery,
  MachinesResponse,
  messageBody,
  moveBody,
  OwnSessionsResponse,
  SessionIdResponse,
  sessionParams,
  settingsQuery,
  startChatBody,
  startSessionBody,
} from './model';
import { startChat, type ChatSubject } from './chats';
import { stopRunHere } from './runs';
import {
  attachSession,
  cancelSessionRun,
  getSession,
  lastStart,
  listChats,
  listOwnSessions,
  listSessions,
  removeSession,
  startSession,
  usedFolders,
  type SessionRow,
} from './sessions';
import { followForList } from './standing';

// What can go wrong with a call that reaches the caller's Labby: not signed in there, and out
// of reach.
const hostErrors = { ...commonErrors, ...errors(409, 502) };

async function onSession(row: SessionRow, use: (live: LiveSession) => Promise<void>) {
  await withSessionHost(row, async (host) => use(await host.session(row.uri)));
  return noContent();
}

// What a chat is about, for a caller who may read it.
async function readableSubject(
  about: { issueId: number } | { projectKey: string },
  user: Parameters<typeof assertPermission>[1],
): Promise<ChatSubject> {
  if ('issueId' in about) {
    const projectId = await getIssueProjectId(about.issueId);
    if (projectId == null) throw new HttpError(404, 'Issue not found');
    await assertPermission(projectId, user, 'work_items', 'read');
    return about;
  }
  const project = await getProjectByRef(about.projectKey, requireUser(user).id);
  if (!project) throw new HttpError(404, 'Project not found');
  await assertPermission(project.id, user, 'work_items', 'read');
  return { project };
}

// The caller's own Labby, the gateway that runs their coding agents, and the agent sessions
// on it that work on issues. It can start programs on the person's machines, so every route
// takes a browser session: an agent holding a key of theirs could otherwise start agents, or
// allow its own steps.
export const labbySessionRoutes = new Elysia({
  name: 'labby-sessions',
  detail: { tags: ['Labby'] },
})
  .use(authContext)
  .macro({
    workItem: entityGuard('work_items', 'Issue not found', (params) =>
      getIssueProjectId(Number(params.issueId)),
    ),
    // A session is its owner's alone, and reached only while they can read its issue.
    ownSession(_enabled: boolean) {
      return {
        async resolve({ params, user }) {
          const { sessionId } = params as { sessionId: number };
          const session = await getSession(Number(sessionId), requireUser(user).id);
          if (!session) throw new HttpError(404, 'Session not found');
          if (session.issueId != null) {
            const projectId = await getIssueProjectId(session.issueId);
            if (projectId == null) throw new HttpError(404, 'Session not found');
            await assertPermission(projectId, user, 'work_items', 'read');
          }
          return { session };
        },
      };
    },
  })
  .onBeforeHandle(({ request }) => {
    requireBrowserSession(request, 'Labby is used from a browser session');
  })

  .get('/labby/machines', ({ user }) => listMachines(requireUser(user).id), {
    response: { 200: MachinesResponse, ...hostErrors },
    detail: { summary: "List the machines the caller's Labby reaches" },
  })

  .get(
    '/labby/agents',
    ({ user, query }) =>
      withHost(requireUser(user).id, query.machine ?? '', async (host) => host.agents()),
    {
      query: machineQuery,
      response: { 200: HostAgentsResponse, ...hostErrors },
      detail: { summary: 'List the coding agents of a machine' },
    },
  )

  .get(
    '/labby/settings',
    ({ user, query }) =>
      withHost(requireUser(user).id, query.machine ?? '', (host) => host.settings(query.provider)),
    {
      query: settingsQuery,
      response: { 200: HostSettingsResponse, ...hostErrors },
      detail: { summary: 'List what a new session of an agent can be set to' },
    },
  )

  .get(
    '/labby/sessions',
    ({ user, query }) =>
      withHost(requireUser(user).id, query.machine ?? '', (host) => host.sessions()),
    {
      query: machineQuery,
      response: { 200: HostedSessionsResponse, ...hostErrors },
      detail: { summary: 'List the latest agent sessions of a machine' },
    },
  )

  .get('/labby/issue-sessions', ({ user }) => listOwnSessions(requireUser(user).id), {
    response: { 200: OwnSessionsResponse, ...errors(401, 403) },
    detail: { summary: "List the caller's latest agent sessions on issues" },
  })

  .get(
    '/labby/chats',
    async ({ user }) => {
      const userId = requireUser(user).id;
      const [sessions, last, folders] = await Promise.all([
        listChats(userId),
        lastStart(null, userId),
        usedFolders(null, userId),
      ]);
      return { sessions, lastStart: last, folders };
    },
    {
      response: { 200: IssueSessionsResponse, ...errors(401, 403) },
      detail: { summary: "List the caller's chats with their Labby's agents" },
    },
  )

  .post(
    '/labby/chats',
    async ({ user, body: { about, ...body }, request, server, set }) => {
      // The agent has to start first, which can take a minute.
      server?.timeout(request, 0);
      const subject = about && (await readableSubject(about, user));
      const { id } = await startChat(requireUser(user).id, { ...body, about: subject });
      set.status = 201;
      return { id };
    },
    {
      body: startChatBody,
      response: { 201: SessionIdResponse, ...hostErrors },
      detail: {
        summary: "Start a chat with an agent of the caller's Labby",
        description: 'It is on no issue, and only the caller sees it.',
      },
    },
  )

  .get(
    '/issues/:issueId/labby-sessions',
    async ({ user, params, projectId }) => {
      const userId = requireUser(user).id;
      const [sessions, last, folders] = await Promise.all([
        listSessions(params.issueId, userId),
        lastStart(projectId, userId),
        usedFolders(projectId, userId),
      ]);
      return { sessions, lastStart: last, folders };
    },
    {
      workItem: 'read',
      params: issueParams,
      response: { 200: IssueSessionsResponse, ...commonErrors },
      detail: { summary: "List the caller's agent sessions on an issue" },
    },
  )

  .post(
    '/issues/:issueId/labby-sessions',
    async ({ user, params, projectId, body, set }) => {
      const [issue, project] = await Promise.all([
        getIssue(params.issueId),
        getProjectById(projectId),
      ]);
      if (!issue || !project) throw new HttpError(404, 'Issue not found');
      const { id } = await startSession(issue, project, requireUser(user), {
        ...body,
        note: body.note?.trim() || null,
      });
      set.status = 201;
      return { id };
    },
    {
      workItem: 'edit',
      params: issueParams,
      body: startSessionBody,
      response: { 201: SessionIdResponse, ...hostErrors },
      detail: {
        summary: 'Start an agent on an issue',
        description:
          "Starts a session of the agent on the caller's machine and makes it the issue's " +
          'delegate. The first start of an agent in a team adds it to the team, owned by the ' +
          'caller, which needs permission to create agents.',
      },
    },
  )

  .post(
    '/issues/:issueId/labby-sessions/attach',
    async ({ user, params, body, set }) => {
      const { id } = await attachSession(params.issueId, requireUser(user).id, body);
      set.status = 201;
      return { id };
    },
    {
      workItem: 'edit',
      params: issueParams,
      body: attachSessionBody,
      response: { 201: SessionIdResponse, ...hostErrors },
      detail: { summary: 'Add a session started elsewhere to an issue' },
    },
  )

  .get(
    '/labby/sessions/:sessionId/stream',
    ({ session, request }) => sseResponse(liveFrames(session, request.signal)),
    {
      ownSession: true,
      params: sessionParams,
      // An SSE stream returned as a raw Response, which the validator cannot describe.
      response: { 200: t.Any(), ...commonErrors },
      detail: { summary: 'Follow an agent session' },
    },
  )

  .post(
    '/labby/sessions/:sessionId/messages',
    async ({ session, body }) => {
      const sent = await onSession(session, async (live) => {
        await live.ready();
        // An agent at work takes a message into its turn; a new turn has to wait for it.
        if (live.view().state === 'idle') await live.send(body.text, crypto.randomUUID());
        else await live.steer(body.text);
      });
      void followForList(session);
      return sent;
    },
    {
      ownSession: true,
      params: sessionParams,
      body: messageBody,
      response: { 204: t.Void(), ...hostErrors },
      detail: { summary: 'Write to an agent session' },
    },
  )

  .post(
    '/labby/sessions/:sessionId/stop',
    async ({ session, user }) => {
      const runId = await cancelSessionRun(session, requireUser(user).id);
      if (runId !== null) stopRunHere(runId);
      return onSession(session, (live) => live.stop()).catch((error: unknown) => {
        // One that has yet to start on Labby is stopped with its run.
        const missing = error instanceof HostError && error.reason === 'missing';
        if (runId !== null && missing) return noContent();
        throw error;
      });
    },
    {
      ownSession: true,
      params: sessionParams,
      response: { 204: t.Void(), ...hostErrors },
      detail: { summary: 'Stop what an agent session is doing' },
    },
  )

  .post(
    '/labby/sessions/:sessionId/approvals',
    ({ session, body }) => onSession(session, (live) => live.approve(body)),
    {
      ownSession: true,
      params: sessionParams,
      body: approvalBody,
      response: { 204: t.Void(), ...hostErrors },
      detail: { summary: 'Allow or refuse a step an agent session asks about' },
    },
  )

  .post(
    '/labby/sessions/:sessionId/answers',
    ({ session, body }) => onSession(session, (live) => live.answer(body)),
    {
      ownSession: true,
      params: sessionParams,
      body: answerBody,
      response: { 204: t.Void(), ...hostErrors },
      detail: { summary: 'Answer a question of an agent session' },
    },
  )

  .post(
    '/labby/sessions/:sessionId/move',
    async ({ session, body, request, server }) => {
      // A long history takes longer than a connection may be quiet.
      server?.timeout(request, 0);
      await moveSession(session, body);
      return noContent();
    },
    {
      ownSession: true,
      params: sessionParams,
      body: moveBody,
      response: { 204: t.Void(), ...hostErrors },
      detail: {
        summary: 'Move an agent session to another machine',
        description:
          'It stays the same session, with its history. The files it works on are not copied: ' +
          'the folder has to be on that machine already.',
      },
    },
  )

  .delete(
    '/labby/sessions/:sessionId',
    async ({ session }) => {
      await removeSession(session);
      return noContent();
    },
    {
      ownSession: true,
      params: sessionParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Take an agent session off its issue',
        description: "The session goes on on the caller's Labby.",
      },
    },
  );
