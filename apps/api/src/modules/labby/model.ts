import { t } from 'elysia';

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
