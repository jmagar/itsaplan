import { useStartLabbyConnection } from '@/services/labby.service';
import { rememberConnectReturn } from '@/utils/connectReturn';

// Sends the person to the sign-in of their Labby, which sends them back to this page.
export function useLabbySignIn() {
  const start = useStartLabbyConnection();
  return {
    isPending: start.isPending || start.isSuccess,
    signIn: (url: string) =>
      start.mutate(url, {
        onSuccess: ({ authorizeUrl }) => {
          rememberConnectReturn();
          window.location.assign(authorizeUrl);
        },
      }),
  };
}
