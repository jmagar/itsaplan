import type { ReactNode } from 'react';
import { CircleStop, CircleX, KeyRound, Moon, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useLabbySignIn } from '@/hooks/useLabbySignIn';
import { useLabbyConnectionQuery } from '@/services/labby.service';
import SessionNotice from './SessionNotice';

export type SessionTroubleKind =
  'signedOut' | 'unreachable' | 'failed' | 'startFailed' | 'stopped' | 'turnFailed';

const LOOKS: Record<SessionTroubleKind, { icon: LucideIcon; tone: 'calm' | 'fail' | 'ask' }> = {
  signedOut: { icon: KeyRound, tone: 'ask' },
  unreachable: { icon: Moon, tone: 'calm' },
  failed: { icon: CircleX, tone: 'fail' },
  startFailed: { icon: CircleX, tone: 'fail' },
  stopped: { icon: CircleStop, tone: 'calm' },
  turnFailed: { icon: CircleX, tone: 'fail' },
};

// Why the session does not go on, with the step that helps.
export default function SessionTrouble({
  kind,
  agent = '',
  machine = '',
  reason,
  children,
}: {
  kind: SessionTroubleKind;
  agent?: string;
  machine?: string;
  // What the agent or Labby said itself.
  reason?: string | null;
  // The button that helps, where it is not the sign-in.
  children?: ReactNode;
}) {
  const t = useTranslations('labby.trouble');
  const url = useLabbyConnectionQuery().data?.url;
  const { signIn, isPending } = useLabbySignIn();
  const hints: Partial<Record<SessionTroubleKind, string>> = {
    signedOut: t('signedOutHint'),
    unreachable: t('unreachableHint'),
    stopped: t('stoppedHint'),
    turnFailed: t('turnFailedHint'),
  };
  let action = children;
  if (kind === 'signedOut') {
    action = url && (
      <Button size="sm" disabled={isPending} onClick={() => signIn(url)}>
        {t('signIn')}
      </Button>
    );
  }
  return (
    <SessionNotice
      {...LOOKS[kind]}
      title={t(kind, { agent, machine })}
      text={hints[kind]}
      actions={action}
    >
      {reason && (
        <p dir="auto" className="mt-1.5 wrap-break-word whitespace-pre-wrap">
          {reason}
        </p>
      )}
    </SessionNotice>
  );
}
