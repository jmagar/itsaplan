import { t } from 'elysia';
import { SESSION_STANDINGS } from './sessions';

export const LabbyConnectionResponse = t.Object({
  url: t.String(),
  connectedAt: t.String(),
  error: t.Nullable(
    t.String({ description: 'Why the sign-in no longer works, until the person signs in again.' }),
  ),
});

export const ConnectionResponse = t.Object({ connection: t.Nullable(LabbyConnectionResponse) });

export const startConnectionBody = t.Object({
  url: t.String({ minLength: 1, maxLength: 2000, description: "Labby's address." }),
});

export const StartConnectionResponse = t.Object({
  authorizeUrl: t.String({ description: 'Where the person signs in to Labby.' }),
});

export const completeConnectionBody = t.Object({
  code: t.String({ minLength: 1, maxLength: 4000 }),
  state: t.String({ minLength: 1, maxLength: 1024 }),
  iss: t.Optional(t.String({ maxLength: 2000 })),
});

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
});

export const moveBody = t.Object({ machine, folder });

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
