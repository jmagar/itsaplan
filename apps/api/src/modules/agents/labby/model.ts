import { t } from 'elysia';
import { SESSION_PURPOSES } from './purpose';
import { SESSION_STANDINGS } from './standing';

export const machineQuery = t.Object({
  machine: t.Optional(
    t.String({
      maxLength: 200,
      description: "A machine of the caller's, by its name there. Left out for the Labby itself.",
    }),
  ),
});

export const MachinesResponse = t.Array(
  t.Object({
    name: t.String({ description: "'' for the Labby itself." }),
    label: t.String(),
    connected: t.Boolean(),
  }),
);

export const HostAgentsResponse = t.Array(t.Object({ provider: t.String(), name: t.String() }));

export const settingsQuery = t.Composite([
  machineQuery,
  t.Object({ provider: t.String({ minLength: 1, maxLength: 100 }) }),
]);

const settingValue = t.Union([t.String(), t.Boolean()]);

export const HostSettingsResponse = t.Array(
  t.Object({
    id: t.String(),
    title: t.String(),
    description: t.Nullable(t.String()),
    choices: t.Array(t.Object({ value: settingValue, label: t.String() })),
  }),
);

export const HostedSessionsResponse = t.Array(
  t.Object({
    uri: t.String(),
    title: t.String(),
    provider: t.String(),
    modifiedAt: t.String(),
  }),
);

export const issueParams = t.Object({ issueId: t.Numeric() });
export const sessionParams = t.Object({ sessionId: t.Numeric() });

const machine = t.String({ maxLength: 200, description: "'' for the caller's Labby itself." });
const provider = t.String({ minLength: 1, maxLength: 100 });
const folder = t.Nullable(
  t.String({
    maxLength: 4000,
    pattern: '^/',
    description: "The folder on that machine the agent works in, or null for the machine's own.",
  }),
);
const config = t.Record(t.String({ maxLength: 100 }), t.Union([t.String(), t.Boolean()]));

const SessionResponse = t.Object({
  id: t.Number(),
  uri: t.String({ description: 'Its address on the Labby, by which other apps open it.' }),
  title: t.String(),
  provider: t.String(),
  machine: t.String(),
  folder: t.Nullable(t.String()),
  agentId: t.Nullable(t.Number()),
  createdAt: t.String(),
  purpose: t.Nullable(t.UnionEnum([...SESSION_PURPOSES])),
  state: t.UnionEnum([...SESSION_STANDINGS]),
  run: t.Nullable(t.Object({ id: t.Number(), state: t.String(), error: t.Nullable(t.String()) })),
});

export const OwnSessionsResponse = t.Array(
  t.Composite([
    SessionResponse,
    t.Object({
      issue: t.Object({
        id: t.Number(),
        identifier: t.String(),
        title: t.String(),
        sequenceNumber: t.Number(),
        projectRef: t.String(),
        workspaceSlug: t.String(),
      }),
    }),
  ]),
);

export const IssueSessionsResponse = t.Object({
  sessions: t.Array(SessionResponse),
  lastStart: t.Nullable(
    t.Object(
      { provider: t.String(), machine: t.String(), folder: t.Nullable(t.String()), config },
      { description: 'How the caller last started an agent in this project.' },
    ),
  ),
  folders: t.Array(t.Object({ machine: t.String(), folder: t.String() }), {
    description: "The folders the caller's sessions in this project worked in, the latest first.",
  }),
});

export const startSessionBody = t.Object({
  provider,
  machine,
  folder,
  config,
  note: t.Nullable(t.String({ maxLength: 10_000 })),
  // Not a UnionEnum, which fills in its first value where none is given.
  purpose: t.Optional(
    t.Union([t.Literal('review'), t.Literal('qa')], {
      description:
        "What it is for, when not the issue's own work: 'review' of the caller's change before " +
        "its QA, or 'qa' of its handoff.",
    }),
  ),
});

export const startChatBody = t.Object({
  provider,
  machine,
  folder,
  config,
  text: t.String({ minLength: 1, maxLength: 20_000 }),
  about: t.Nullable(
    t.Union([
      t.Object({ issueId: t.Number() }),
      t.Object({ projectKey: t.String({ minLength: 1, maxLength: 200 }) }),
    ]),
    { description: 'What the agent is told it is about, along with the text.' },
  ),
});

export const moveBody = t.Object({
  machine,
  folder,
  accounts: t.Optional(
    t.Record(t.String({ maxLength: 100 }), t.String({ minLength: 1, maxLength: 200 }), {
      description:
        'The account on that machine by agent, as { "claude": id }. An agent that is not named ' +
        'keeps its account, and where the machine does not have it, the session stays: the error ' +
        'LABBY_MOVE_ACCOUNT has the `provider` and the `choices`.',
    }),
  ),
});

export const attachSessionBody = t.Object({
  machine,
  uri: t.String({ maxLength: 500, pattern: '^ahp-session:/' }),
});

export const SessionIdResponse = t.Object({ id: t.Number() });

export const messageBody = t.Object({ text: t.String({ minLength: 1, maxLength: 100_000 }) });

const chat = t.String({ maxLength: 500, pattern: '^ahp-chat:' });
const id = t.String({ minLength: 1, maxLength: 500 });

export const approvalBody = t.Object({
  chat,
  turnId: id,
  toolCallId: id,
  forResult: t.Boolean(),
  approved: t.Boolean(),
  optionId: t.Optional(id),
});

export const answerBody = t.Object({
  chat,
  requestId: id,
  response: t.Union([t.Literal('accept'), t.Literal('decline')]),
  answers: t.Optional(
    t.Record(
      t.String({ maxLength: 500 }),
      t.Object({
        state: t.Union([t.Literal('submitted'), t.Literal('skipped')]),
        value: t.Optional(
          t.Object({
            kind: t.UnionEnum(['text', 'number', 'boolean', 'selected', 'selected-many']),
            value: t.Union([t.String(), t.Number(), t.Boolean(), t.Array(t.String())]),
            freeformValues: t.Optional(t.Array(t.String())),
          }),
        ),
        // An own answer in place of the choices.
        freeformValues: t.Optional(t.Array(t.String())),
      }),
      { description: "The answers by their question's id, as the Agent Host Protocol has them." },
    ),
  ),
});
