import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { completeLabbyConnection } from '@/lib/api/endpoints/labby';
import {
  connectRoamAccount,
  disconnectRoamAccount,
  getRoamAccount,
} from '@/lib/api/endpoints/roam';
import { useLabbyRefresh } from '@/services/labby.service';
import { qk } from '@/services/queryKeys';
import { takeRoamSignIn } from '../utils/roamSignIn';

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

// Finishes the sign-in to Labby, and connects Roam when that is what it was for. The page Labby
// sends the user back to renders a failure of the sign-in itself.
export function useCompleteLabbySignIn() {
  const refresh = useLabbyRefresh();
  return useMutation({
    mutationFn: async (answer: { code: string; state: string; iss?: string }) => {
      await completeLabbyConnection(answer);
      if (!takeRoamSignIn()) return;
      await connectRoamAccount().catch((error: Error) => toast.error(error.message));
    },
    onSuccess: refresh,
    meta: { suppressErrorToast: true },
  });
}

export function useDisconnectRoam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: disconnectRoamAccount,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.roamAccount }),
  });
}
