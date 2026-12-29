import { t } from 'elysia';
import { QA_STATES } from './service';

export const issueParams = t.Object({ issueId: t.Numeric() });

const text = t.Nullable(t.String());

export const IssueQaResponse = t.Object({
  state: t.UnionEnum([...QA_STATES], {
    description:
      "'own': the caller made the change. 'untracked': VML has no such issue, so no batch can take it. 'waiting': kept for the next " +
      "batch. 'suggested': the result waits for the caller's yes in VML. 'over': they gave it.",
  }),
  handoff: t.Nullable(t.Object({ developer: t.String(), build: t.String() })),
  key: t.Nullable(t.String({ description: 'The key VML has the issue under.' })),
  url: t.Nullable(t.String({ description: "The issue's page on the tracker VML has it from." })),
  why: text,
  batch: t.Nullable(t.Array(t.String())),
  checks: t.Array(
    t.Object({
      text: t.String(),
      state: t.UnionEnum(['waiting', 'checking', 'held', 'broke']),
    }),
  ),
  result: t.Nullable(
    t.Object({
      verdict: t.UnionEnum(['pass', 'fail']),
      why: t.String(),
      given: t.Boolean(),
    }),
  ),
  next: t.Array(t.Object({ issueId: t.Number(), identifier: t.String(), title: t.String() }), {
    description: "The issues that wait for the caller's next batch.",
  }),
  batches: t.Array(t.Object({ session: t.String(), keys: t.Array(t.String()) }), {
    description: 'Running batches of the caller that this issue can join.',
  }),
});

export const batchBody = t.Object({
  session: t.Nullable(
    t.String({
      minLength: 1,
      maxLength: 300,
      description: 'A running batch to join. null keeps the issue for the next one.',
    }),
  ),
});
