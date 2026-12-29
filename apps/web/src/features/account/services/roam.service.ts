import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  completeRoamLink,
  listRoamAccounts,
  startRoamLink,
  unlinkRoamAccount,
} from '@/lib/api/endpoints/roam';
import { qk } from '@/services/queryKeys';

// The session user's Roam accounts, one per Roam. `pollMs` turns on polling while a connection
// is in progress: the link the bot sent opens in another tab.
export function useRoamAccountsQuery(pollMs?: number) {
  return useQuery({
    queryKey: qk.roamAccounts,
    queryFn: () => listRoamAccounts(),
    refetchInterval: pollMs ?? false,
  });
}

export function useStartRoamLink() {
  return useMutation({ mutationFn: startRoamLink });
}

export function useDisconnectRoam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: unlinkRoamAccount,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.roamAccounts }),
  });
}

// The page the link opens renders its own failure. It is the page of the services that send a
// state back too, and a link has none.
export function useCompleteRoamLink() {
  return useMutation({
    mutationFn: ({ code }: { code: string; state: string }) => completeRoamLink(code),
    meta: { suppressErrorToast: true },
  });
}
