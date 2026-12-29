'use client';

import { useTranslations } from 'next-intl';
import AccountConnectCallback from './components/shared/AccountConnectCallback';
import { useCompleteRoamLink } from './services/roam.service';

// Where the link the Roam bot sends opens (/roam/connect).
export default function AccountRoamConnectPage() {
  const t = useTranslations('account.notifications');
  const complete = useCompleteRoamLink();
  return (
    <AccountConnectCallback
      complete={complete}
      withoutState
      text={{
        title: t('roamAccount'),
        connecting: t('roamConnecting'),
        connected: t('roamConnectedToast'),
        failed: t('roamConnectFailed'),
        cancelled: t('roamLinkIncomplete'),
        back: t('roamBack'),
      }}
    />
  );
}
