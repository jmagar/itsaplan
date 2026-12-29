'use client';

import { useTranslations } from 'next-intl';
import AccountConnectCallback from './components/shared/AccountConnectCallback';
import { useCompleteRoamSignIn } from './services/roam.service';

// Where Labby sends the user back after its sign-in (/account/labby).
export default function AccountLabbyPage() {
  const t = useTranslations('account.notifications');
  const complete = useCompleteRoamSignIn();
  return (
    <AccountConnectCallback
      complete={complete}
      text={{
        title: t('roamAccount'),
        connecting: t('roamConnecting'),
        connected: t('roamConnectedToast'),
        failed: t('roamConnectFailed'),
        cancelled: t('roamConnectCancelled'),
        back: t('roamBack'),
      }}
    />
  );
}
