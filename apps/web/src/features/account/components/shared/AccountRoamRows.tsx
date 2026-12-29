'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useDisconnectRoam, useRoamAccountsQuery } from '../../services/roam.service';
import AccountConnectButton from './AccountConnectButton';
import AccountRoamConnectDialog from './AccountRoamConnectDialog';
import AccountServiceRow from './AccountServiceRow';

// The user's Roam accounts: a row for each Roam their projects send to, and for each they are
// still connected to.
export default function AccountRoamRows({ icon }: { icon: ReactNode }) {
  const t = useTranslations('account.notifications');
  const tAccounts = useTranslations('account.accounts');
  const { data: accounts } = useRoamAccountsQuery();
  const disconnect = useDisconnectRoam();
  const [connecting, setConnecting] = useState<string | null>(null);

  return (
    <>
      {accounts?.map(({ roamId, roamName, link }) => {
        const roam = roamName ?? t('roam');
        return (
          <AccountServiceRow
            key={roamId}
            icon={icon}
            name={t('roam')}
            info={
              link
                ? t('roamLinked', { name: link.name ?? tAccounts('connected'), roam })
                : t('roamNotConnected', { roam })
            }
          >
            <AccountConnectButton
              service={t('roam')}
              connected={link !== null}
              busy={disconnect.isPending}
              disconnectWarning={tAccounts('roamDisconnectWarning', { roam })}
              onConnect={() => setConnecting(roamId)}
              onDisconnect={() => disconnect.mutateAsync(roamId)}
            />
          </AccountServiceRow>
        );
      })}
      {connecting && (
        <AccountRoamConnectDialog roamId={connecting} onClose={() => setConnecting(null)} />
      )}
    </>
  );
}
