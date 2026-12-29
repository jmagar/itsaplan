'use client';

import { useTranslations } from 'next-intl';
import AccountConnectCallback from './components/shared/AccountConnectCallback';
import { useCompleteLabbySignIn } from './services/roam.service';

// Where Labby sends the user back after its sign-in (/account/labby).
export default function AccountLabbyPage() {
  const t = useTranslations('labby.connection.callback');
  const complete = useCompleteLabbySignIn();
  return (
    <AccountConnectCallback
      complete={complete}
      text={{
        title: t('title'),
        connecting: t('connecting'),
        connected: t('connected'),
        failed: t('failed'),
        cancelled: t('cancelled'),
        back: t('back'),
      }}
    />
  );
}
