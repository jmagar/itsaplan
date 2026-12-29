import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useLabbySignIn } from '@/hooks/useLabbySignIn';

export default function AccountLabbyProblem({
  kind,
  url,
  busy,
  onRetry,
}: {
  kind: 'signedOut' | 'unreachable';
  url: string;
  busy: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('labby.connection');
  const { signIn, isPending } = useLabbySignIn();
  const signedOut = kind === 'signedOut';
  return (
    <Alert>
      <TriangleAlert className={signedOut ? 'text-warning' : 'text-destructive'} />
      <AlertTitle>{t(signedOut ? 'ended' : 'away')}</AlertTitle>
      <AlertDescription>
        {t(signedOut ? 'endedHint' : 'awayHint')}
        <Button
          size="sm"
          variant={signedOut ? 'default' : 'outline'}
          className="mt-2 max-md:h-11"
          disabled={signedOut ? isPending : busy}
          onClick={() => (signedOut ? signIn(url) : onRetry())}
        >
          {t(signedOut ? 'signIn' : 'tryNow')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
