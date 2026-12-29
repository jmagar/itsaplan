import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { ApiError } from '@/lib/api/core/client';
import {
  answerLabbyQuestion,
  attachLabbySession,
  decideLabbyStep,
  getIssueLabbySessions,
  getLabbyAgents,
  getLabbyChats,
  getLabbyConnection,
  getLabbyHostedSessions,
  getLabbyMachines,
  getLabbySettings,
  getOwnLabbySessions,
  LABBY_SIGN_IN,
  moveLabbySession,
  removeLabbyConnection,
  removeLabbySession,
  sendLabbyMessage,
  startLabbyChat,
  startLabbyConnection,
  startLabbySession,
  stopLabbySession,
  type LabbyAnswer,
  type LabbyApprovalWait,
  type LabbyConnection,
  type LabbyPurpose,
  type LabbyQuestionWait,
  type LabbySessionMove,
  type LabbySessionStart,
} from '@/lib/api/endpoints/labby';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { revScope } from '@/utils/revScopes';
import { qk } from './queryKeys';

// Every page asks whether the person has a Labby, and few have one, so the answer is kept until
// they connect or disconnect, or until `askLabby` learns that the sign-in ended.
export function useLabbyConnectionQuery(enabled = true) {
  return useQuery({
    queryKey: qk.labbyConnection,
    queryFn: getLabbyConnection,
    enabled,
    staleTime: Infinity,
  });
}

// Asks Labby. When it answers that the sign-in ended, the connection says so on every screen.
async function askLabby<T>(client: QueryClient, ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    if (error instanceof ApiError && error.code === LABBY_SIGN_IN) {
      client.setQueryData<LabbyConnection | null>(
        qk.labbyConnection,
        (now) => now && { ...now, error: error.message },
      );
    }
    throw error;
  }
}

export function useStartLabbyConnection() {
  return useMutation({ mutationFn: startLabbyConnection });
}

// Another connection has other machines, agents and sessions, so everything of Labby is read
// again.
export function useLabbyRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [qk.labby, qk.ownLabbySessions, qk.allIssueLabbySessions, qk.roamAccount].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

export function useRemoveLabbyConnection() {
  return useMutation({ mutationFn: removeLabbyConnection, onSuccess: useLabbyRefresh() });
}

export function useLabbyMachinesQuery(enabled = true) {
  return useQuery({
    queryKey: qk.labbyMachines,
    queryFn: ({ client }) => askLabby(client, getLabbyMachines),
    enabled,
  });
}

export function useLabbyAgentsQuery(machine: string, enabled = true) {
  return useQuery({
    queryKey: qk.labbyAgents(machine),
    queryFn: ({ client }) => askLabby(client, () => getLabbyAgents(machine)),
    enabled,
  });
}

export function useLabbySettingsQuery(machine: string, provider: string | null) {
  return useQuery({
    queryKey: qk.labbySettings(machine, provider ?? ''),
    queryFn: ({ client }) => askLabby(client, () => getLabbySettings(machine, provider!)),
    enabled: provider !== null,
  });
}

export function useLabbyHostedSessionsQuery(machine: string) {
  return useQuery({
    queryKey: qk.labbyHostedSessions(machine),
    queryFn: ({ client }) => askLabby(client, () => getLabbyHostedSessions(machine)),
  });
}

// The caller's agent sessions on the issue, or for null their chats, which are on none. A session
// that starts, ends or gets its title moves the marker.
export function useIssueLabbySessionsQuery(issueId: number | null, enabled = true) {
  const queryKey = qk.issueLabbySessions(issueId);
  const scope = issueId === null ? revScope.labbySessions : revScope.issue(issueId);
  useLiveRefresh({ scope, targets: [queryKey], enabled });
  const queryFn = () => (issueId === null ? getLabbyChats() : getIssueLabbySessions(issueId));
  return useQuery({ queryKey, queryFn, enabled });
}

// The caller's latest sessions on every issue.
export function useOwnLabbySessionsQuery() {
  useLiveRefresh({ scope: revScope.labbySessions, targets: [qk.ownLabbySessions] });
  return useQuery({ queryKey: qk.ownLabbySessions, queryFn: getOwnLabbySessions });
}

function useIssueSessionsRefresh(issueId: number | null) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: qk.issueLabbySessions(issueId) });
}

const startKey = (issueId: number | null) => ['startLabbySession', issueId];

// Also of a start begun on a screen that is gone since.
export const useIsStartingLabbySession = (issueId: number | null) =>
  useIsMutating({ mutationKey: startKey(issueId) }) > 0;

export function useStartLabbySession(issueId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationKey: startKey(issueId),
    mutationFn: (start: LabbySessionStart & { note: string | null; purpose?: LabbyPurpose }) =>
      askLabby(client, () => startLabbySession(issueId, start)),
    meta: { suppressErrorToast: true },
    // The agent also becomes the issue's delegate.
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: qk.issueLabbySessions(issueId) }),
        client.invalidateQueries({ queryKey: qk.issue(issueId) }),
      ]),
  });
}

export function useStartLabbyChat() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: startKey(null),
    mutationFn: (start: Parameters<typeof startLabbyChat>[0]) =>
      askLabby(client, () => startLabbyChat(start)),
    meta: { suppressErrorToast: true },
    // Also after an error: one that may have got the message is on the list.
    onSettled: () => client.invalidateQueries({ queryKey: qk.issueLabbySessions(null) }),
  });
}

export function useAttachLabbySession(issueId: number) {
  return useMutation({
    mutationFn: (session: { machine: string; uri: string }) => attachLabbySession(issueId, session),
    onSuccess: useIssueSessionsRefresh(issueId),
  });
}

export function useRemoveLabbySession(issueId: number | null) {
  return useMutation({
    mutationFn: removeLabbySession,
    onSuccess: useIssueSessionsRefresh(issueId),
  });
}

// The live session finds its new machine by itself.
export function useMoveLabbySession(issueId: number | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...to }: { id: number } & LabbySessionMove) =>
      askLabby(client, () => moveLabbySession(id, to)),
    meta: { suppressErrorToast: true },
    onSuccess: useIssueSessionsRefresh(issueId),
  });
}

// The next ones change what the live session shows, so there is nothing to refresh.

export function useSendLabbyMessage(sessionId: number) {
  return useMutation({ mutationFn: (text: string) => sendLabbyMessage(sessionId, text) });
}

export function useStopLabbySession(sessionId: number) {
  return useMutation({ mutationFn: () => stopLabbySession(sessionId) });
}

export function useDecideLabbyStep(sessionId: number) {
  return useMutation({
    mutationFn: ({
      wait,
      ...decision
    }: {
      wait: LabbyApprovalWait;
      approved: boolean;
      optionId?: string;
    }) => decideLabbyStep(sessionId, wait, decision),
  });
}

export function useAnswerLabbyQuestion(sessionId: number) {
  return useMutation({
    mutationFn: ({
      wait,
      answers,
    }: {
      wait: LabbyQuestionWait;
      answers: Record<string, LabbyAnswer> | null;
    }) => answerLabbyQuestion(sessionId, wait, answers),
  });
}
