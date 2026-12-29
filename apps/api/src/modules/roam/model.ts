import { t } from 'elysia';

export const WorkspaceRoamSettingsResponse = t.Object({
  enabled: t.Boolean(),
  botUrl: t.String({ description: "Where the workspace's Roam bot takes events, or empty." }),
  hasBotSecret: t.Boolean(),
});

export const WorkspaceRoamSettingsBody = t.Object({
  enabled: t.Optional(t.Boolean()),
  botUrl: t.Optional(t.String({ maxLength: 2000 })),
  botSecret: t.Optional(t.String({ maxLength: 500 })),
});

export const RoamAccountResponse = t.Object({
  hasBot: t.Boolean({
    description: 'Whether the Roam bot of a workspace writes to the caller without an account.',
  }),
  account: t.Nullable(
    t.Object({
      name: t.Nullable(t.String()),
      roamName: t.Nullable(t.String()),
      error: t.Nullable(
        t.String({
          description: 'Why their Labby no longer reaches Roam, until the person signs in again.',
        }),
      ),
    }),
  ),
});
