import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLabbySignIn } from '@/hooks/useLabbySignIn';
import AccountLabbyMap from './AccountLabbyMap';

// The address alone is enough: the person signs in on their Labby's own page.
export default function AccountLabbyForm() {
  const t = useTranslations('labby.connection');
  const [address, setAddress] = useState('');
  const { signIn, isPending } = useLabbySignIn();
  const url = address.trim();
  return (
    <AccountLabbyMap light={isPending ? 'work' : 'idle'} machines={[]}>
      <p className="mt-0.5 text-pretty text-muted-foreground">{t('hint')}</p>
      <form
        className="mt-4 grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (url) signIn(/^https?:\/\//i.test(url) ? url : `https://${url}`);
        }}
      >
        <Input
          dir="ltr"
          className="rounded-[10px]"
          aria-label={t('address')}
          placeholder={t('addressPlaceholder')}
          autoComplete="url"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <Button type="submit" disabled={!url || isPending}>
          {t('connect')}
        </Button>
      </form>
    </AccountLabbyMap>
  );
}
