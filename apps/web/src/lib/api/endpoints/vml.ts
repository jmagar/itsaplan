import { request } from '@/lib/api/core/client';

// The QA of an issue in the caller's own VML, a server of their Labby. Mirrors modules/agents/vml
// in the api.

export type IssueQaState =
  | 'none'
  | 'untracked'
  | 'open'
  | 'own'
  | 'refused'
  | 'waiting'
  | 'starting'
  | 'failed'
  | 'running'
  | 'suggested'
  | 'over';

export interface VmlCheck {
  text: string;
  state: 'waiting' | 'checking' | 'held' | 'broke';
}

export interface IssueQa {
  state: IssueQaState;
  handoff: { developer: string; build: string } | null;
  // The key VML has the issue under, and its page there.
  key: string | null;
  url: string | null;
  why: string | null;
  batch: string[] | null;
  checks: VmlCheck[];
  // Until it is given, VML only suggests it.
  result: { verdict: 'pass' | 'fail'; why: string; given: boolean } | null;
  // What waits for the next batch.
  next: { issueId: number; identifier: string; title: string }[];
  // The running batches it can still join.
  batches: { session: string; keys: string[] }[];
}

export const getIssueQa = (issueId: number) => request<IssueQa>(`/issues/${issueId}/qa`);

export const startIssueQa = (issueId: number) =>
  request<void>(`/issues/${issueId}/qa/start`, { method: 'POST' });

// Null keeps it for the next batch.
export const addIssueToBatch = (issueId: number, session: string | null) =>
  request<void>(`/issues/${issueId}/qa/batch`, {
    method: 'PUT',
    body: JSON.stringify({ session }),
  });

export const leaveIssueBatch = (issueId: number) =>
  request<void>(`/issues/${issueId}/qa/batch`, { method: 'DELETE' });
