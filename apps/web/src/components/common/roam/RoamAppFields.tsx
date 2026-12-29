import { useTranslations } from 'next-intl';
import type { RoamApp } from '@/lib/api/endpoints/roam';
import type { RoamAppForm } from '@/hooks/useRoamAppForm';
import SecretInput from '@/components/common/inputs/SecretInput';
import { Label } from '@/components/ui/label';

// A Roam API client: its key, sent only when typed, and the Roam the key belongs to.
export default function RoamAppFields({ app, form }: { app: RoamApp; form: RoamAppForm }) {
  const t = useTranslations('common.roamApp');
  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">{t('setup')}</p>
      <div className="space-y-1.5 sm:max-w-md">
        <Label htmlFor="roam-api-key">{t('apiKey')}</Label>
        <SecretInput
          id="roam-api-key"
          value={form.apiKey}
          onChange={form.setApiKey}
          hasStored={app.hasApiKey}
          placeholder="rmk-…"
        />
        <p className="text-xs text-muted-foreground">{t('apiKeyHint')}</p>
      </div>
      {app.roamName && (
        <div className="space-y-1 border-t border-border/60 pt-4">
          <div className="text-sm font-medium">{t('roam')}</div>
          <p className="text-sm" dir="auto">
            {app.roamName}
          </p>
          <p className="text-xs text-muted-foreground">{t('roamHint')}</p>
        </div>
      )}
    </div>
  );
}
