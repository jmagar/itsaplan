'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLabbySignIn } from '@/hooks/useLabbySignIn';
import { rememberRoamSignIn } from '../../utils/roamSignIn';

// Asks for the address of the user's Labby and leaves for its sign-in, which comes back to
// /account/labby.
export default function AccountLabbyDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('account.notifications');
  const tCommon = useTranslations('common');
  const [url, setUrl] = useState('');
  const { signIn, isPending } = useLabbySignIn();

  function submit(event: FormEvent) {
    event.preventDefault();
    rememberRoamSignIn();
    signIn(url.trim());
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('roamConnectTitle')}</DialogTitle>
            <DialogDescription>{t('roamConnectHint')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="labby-url">{t('labbyAddress')}</Label>
            <Input
              id="labby-url"
              type="url"
              required
              placeholder="https://labby.example.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              dir="ltr"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tCommon('cancel')}
            </Button>
            <Button type="submit" disabled={isPending || !url.trim()}>
              {t('labbySignIn')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
