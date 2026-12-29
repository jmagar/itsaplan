'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth-client';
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
import { useRoamAccountsQuery, useStartRoamLink } from '../../services/roam.service';

const POLL_INTERVAL_MS = 2000;
// As long as the link works.
const POLL_TIMEOUT_MS = 15 * 60_000;

// Connects the user's account in one Roam. The bot sends a link to the account with the email,
// and opening it connects the account in another tab, so the dialog asks for the connection
// until it is there.
export default function AccountRoamConnectDialog({
  roamId,
  onClose,
}: {
  roamId: string;
  onClose: () => void;
}) {
  const t = useTranslations('account.notifications');
  const tCommon = useTranslations('common');
  const { data: session } = useSession();
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [sentAt, setSentAt] = useState<number | null>(null);
  const waiting = sentAt !== null;
  const { data: accounts } = useRoamAccountsQuery(waiting ? POLL_INTERVAL_MS : undefined);
  const start = useStartRoamLink();
  const linked = accounts?.some((account) => account.roamId === roamId && account.link) ?? false;

  useEffect(() => {
    if (sentAt === null) return;
    const stop = setTimeout(() => setSentAt(null), POLL_TIMEOUT_MS);
    return () => clearTimeout(stop);
  }, [sentAt]);

  useEffect(() => {
    if (!linked) return;
    toast.success(t('roamConnectedToast'));
    onClose();
  }, [linked, t, onClose]);

  function send(event: FormEvent) {
    event.preventDefault();
    start.mutate({ roamId, email: email.trim() }, { onSuccess: () => setSentAt(Date.now()) });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={send} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('roamConnectTitle')}</DialogTitle>
            <DialogDescription>{t('roamConnectHint')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="roam-email">{t('roamEmail')}</Label>
            <Input
              id="roam-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              dir="ltr"
            />
          </div>
          <div role="status" className="empty:hidden">
            {waiting && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {t('roamWaiting')}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tCommon('cancel')}
            </Button>
            <Button type="submit" disabled={start.isPending || !email.trim()}>
              {t('roamSendLink')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
