import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addIssueToBatch,
  getIssueQa,
  leaveIssueBatch,
  startIssueQa,
  type IssueQa,
} from '@/lib/api/endpoints/vml';
import { qk } from './queryKeys';

// VML does not tell when a QA moves on, so it is asked again while one is under way.
const EVERY_MS: Partial<Record<IssueQa['state'], number>> = {
  starting: 5_000,
  running: 20_000,
  suggested: 30_000,
};

export function useIssueQaQuery(issueId: number, enabled: boolean) {
  return useQuery({
    queryKey: qk.issueQa(issueId),
    queryFn: () => getIssueQa(issueId),
    enabled,
    refetchInterval: ({ state }) => (state.data && EVERY_MS[state.data.state]) ?? false,
  });
}

// What is done to one issue of a batch shows on the others too.
function useQaChange<T = void>(change: (input: T) => Promise<void>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => client.invalidateQueries({ queryKey: qk.allIssueQa }),
  });
}

export const useStartIssueQa = (issueId: number) => useQaChange(() => startIssueQa(issueId));

export const useAddIssueToBatch = (issueId: number) =>
  useQaChange((session: string | null) => addIssueToBatch(issueId, session));

export const useLeaveIssueBatch = (issueId: number) => useQaChange(() => leaveIssueBatch(issueId));
