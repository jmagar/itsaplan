import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { completeLabbySignIn, forgetLabby, startLabbySignIn } from '@/lib/api/endpoints/labby';
import { connectRoamAccount, getRoamAccount } from '@/lib/api/endpoints/roam';
import { qk } from '@/services/queryKeys';

export function useRoamAccountQuery() {
  return useQuery({ queryKey: qk.roamAccount, queryFn: () => getRoamAccount() });
}

// The row that connects shows a failure itself: a missing sign-in opens its dialog.
export function useConnectRoam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: connectRoamAccount,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.roamAccount }),
    meta: { suppressErrorToast: true },
  });
}

// Returns the address to sign in at; the browser leaves for it.
export function useStartLabbySignIn() {
  return useMutation({ mutationFn: startLabbySignIn });
}

// The page Labby sends the user back to renders its own failure.
export function useCompleteRoamSignIn() {
  return useMutation({
    mutationFn: async (answer: { code: string; state: string; iss?: string }) => {
      await completeLabbySignIn(answer);
      await connectRoamAccount();
    },
    meta: { suppressErrorToast: true },
  });
}

// Roam is reached through Labby alone, so its sign-in goes too.
export function useDisconnectRoam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: forgetLabby,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.roamAccount }),
  });
}
