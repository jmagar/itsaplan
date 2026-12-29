import { t } from 'elysia';

const roamAppFields = {
  hasApiKey: t.Boolean(),
  // Resolved from the API key when it is saved, so the administrator can confirm it.
  roamName: t.String(),
};

const roamAppPatchFields = {
  apiKey: t.Optional(t.String({ maxLength: 500 })),
};

export const InstanceRoamSettingsResponse = t.Object({ enabled: t.Boolean(), ...roamAppFields });

export const InstanceRoamSettingsBody = t.Object({
  enabled: t.Optional(t.Boolean()),
  ...roamAppPatchFields,
});

export const WorkspaceRoamSettingsResponse = t.Object({
  enabled: t.Boolean(),
  own: t.Boolean(),
  ...roamAppFields,
  instanceRoamName: t.Nullable(t.String()),
});

export const WorkspaceRoamSettingsBody = t.Object({
  enabled: t.Boolean(),
  own: t.Boolean(),
  ...roamAppPatchFields,
});

export const RoamAccountResponse = t.Object({
  roamId: t.String(),
  roamName: t.Nullable(t.String()),
  available: t.Boolean({
    description: "Whether one of the user's projects sends to this Roam.",
  }),
  link: t.Nullable(t.Object({ name: t.Nullable(t.String()), linkedAt: t.String() })),
});

export const RoamLinkStartBody = t.Object({
  email: t.String({ format: 'email', maxLength: 320 }),
});

export const RoamLinkCompleteBody = t.Object({
  code: t.String({ minLength: 1, maxLength: 64 }),
});
