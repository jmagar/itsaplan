import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLabbySignIn } from '@/hooks/useLabbySignIn';

// The address alone is enough: the person signs in on their Labby's own page.
export default function AccountLabbyForm() {
  const t = useTranslations('labby.connection');
  const [address, setAddress] = useState('');
  const { signIn, isPending } = useLabbySignIn();
  const url = address.trim();
  return (
    <form
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg bg-muted/30 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (url) signIn(/^https?:\/\//i.test(url) ? url : `https://${url}`);
      }}
    >
      <div className="max-w-md min-w-48 flex-1 space-y-1">
        <p className="text-sm font-medium">{t('name')}</p>
        <p className="text-xs text-muted-foreground">{t('hint')}</p>
      </div>
      <div className="flex min-w-0 flex-1 basis-72 gap-2">
        <Input
          dir="ltr"
          className="h-8"
          aria-label={t('address')}
          placeholder={t('addressPlaceholder')}
          autoComplete="url"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={!url || isPending}>
          {t('connect')}
        </Button>
      </div>
    </form>
  );
}
