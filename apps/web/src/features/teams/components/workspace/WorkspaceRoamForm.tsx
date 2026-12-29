'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type {
  WorkspaceRoamSettings,
  WorkspaceRoamSettingsPatch,
} from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspaceRoamSettings } from '@/services/workspaces.service';
import EnabledSwitch from '@/components/common/inputs/EnabledSwitch';
import SecretInput from '@/components/common/inputs/SecretInput';
import SectionPageView from '@/components/common/page/SectionPageView';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// The switch saves on change, the bot by its card's button. Saving an empty address removes the
// bot, and its secret with it.
export default function WorkspaceRoamForm({
  workspaceId,
  settings,
}: {
  workspaceId: number;
  settings: WorkspaceRoamSettings;
}) {
  const t = useTranslations('teams.workspace.roam');
  const tCommon = useTranslations('common');
  const update = useUpdateWorkspaceRoamSettings(workspaceId);
  const [address, setAddress] = useState(settings.botUrl);
  const [secret, setSecret] = useState('');

  const botUrl = address.trim();
  const botSecret = secret.trim();
  const dirty = botUrl !== settings.botUrl || botSecret !== '';
  const complete = botUrl === '' || settings.hasBotSecret || botSecret !== '';

  function save(patch: WorkspaceRoamSettingsPatch) {
    update.mutate(patch, {
      onSuccess: () => {
        setSecret('');
        toast.success(t('saved'));
      },
    });
  }

  return (
    <SectionPageView title={t('title')} description={t('description')}>
      <SettingsSection
        title={t('notifications')}
        description={t('notificationsHint')}
        action={
          <EnabledSwitch
            checked={settings.enabled}
            disabled={update.isPending}
            onChange={(enabled) => save({ enabled })}
          />
        }
      >
        {settings.enabled && (
          <SettingsCard className="space-y-4 p-4">
            <div className="space-y-1">
              <div className="text-sm font-medium">{t('bot')}</div>
              <p className="text-xs text-muted-foreground">{t('botHint')}</p>
            </div>
            <div className="space-y-1.5 sm:max-w-md">
              <Label htmlFor="roam-bot-url">{t('botUrl')}</Label>
              <Input
                id="roam-bot-url"
                type="url"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="https://…"
                autoComplete="off"
                dir="ltr"
              />
            </div>
            <div className="space-y-1.5 sm:max-w-md">
              <Label htmlFor="roam-bot-secret">{t('botSecret')}</Label>
              <SecretInput
                id="roam-bot-secret"
                value={secret}
                onChange={setSecret}
                hasStored={settings.hasBotSecret}
              />
              <p className="text-xs text-muted-foreground">{t('botSecretHint')}</p>
            </div>
            <Button
              size="sm"
              disabled={!complete || !dirty || update.isPending}
              onClick={() => save({ botUrl, ...(botSecret && { botSecret }) })}
            >
              {update.isPending ? tCommon('saving') : tCommon('save')}
            </Button>
          </SettingsCard>
        )}
      </SettingsSection>
    </SectionPageView>
  );
}
