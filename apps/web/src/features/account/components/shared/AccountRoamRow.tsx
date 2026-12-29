'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api/core/client';
import { LABBY_SIGN_IN } from '@/lib/api/endpoints/labby';
import {
  useConnectRoam,
  useDisconnectRoam,
  useRoamAccountQuery,
} from '../../services/roam.service';
import AccountConnectButton from './AccountConnectButton';
import AccountLabbyDialog from './AccountLabbyDialog';
import AccountServiceRow from './AccountServiceRow';

// The user's Roam account, connected through their own Labby.
export default function AccountRoamRow({ icon }: { icon: ReactNode }) {
  const t = useTranslations('account.notifications');
  const tAccounts = useTranslations('account.accounts');
  const { data, isPending } = useRoamAccountQuery();
  const connect = useConnectRoam();
  const disconnect = useDisconnectRoam();
  const [signingIn, setSigningIn] = useState(false);
  if (isPending) return null;

  const account = data?.account;
  const unlinked = data?.hasBot ? t('roamThroughBot') : t('roamNotConnected');
  const roam = account?.roamName ?? t('roam');
  const linked = account && t('roamLinked', { name: account.name ?? tAccounts('connected'), roam });

  function start() {
    connect.mutate(undefined, {
      onSuccess: () => toast.success(t('roamConnectedToast')),
      onError: (error) => {
        if (error instanceof ApiError && error.code === LABBY_SIGN_IN) setSigningIn(true);
        else toast.error(error.message);
      },
    });
  }

  return (
    <AccountServiceRow
      icon={icon}
      name={t('roam')}
      info={account?.error ? t('roamSignInEnded') : (linked ?? unlinked)}
    >
      <AccountConnectButton
        service={t('roam')}
        connected={!!account && !account.error}
        busy={connect.isPending || disconnect.isPending}
        disconnectWarning={tAccounts('roamDisconnectWarning', { roam })}
        onConnect={start}
        onDisconnect={() => disconnect.mutateAsync()}
      />
      {signingIn && <AccountLabbyDialog onClose={() => setSigningIn(false)} />}
    </AccountServiceRow>
  );
}
