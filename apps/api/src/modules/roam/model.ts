import { t } from 'elysia';

export const RoamAccountResponse = t.Object({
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
