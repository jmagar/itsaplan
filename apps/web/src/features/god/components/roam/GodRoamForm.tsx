'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { InstanceRoamSettings } from '@/lib/api/endpoints/god';
import { useRoamAppForm } from '@/hooks/useRoamAppForm';
import RoamAppFields from '@/components/common/roam/RoamAppFields';
import SettingsCard from '@/components/common/page/SettingsCard';
import EnabledSwitch from '@/components/common/inputs/EnabledSwitch';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';
import GodSectionPage from '../GodSectionPage';
import { useUpdateInstanceRoamSettings } from '../../services/god.service';

// The instance's API client. It can be turned on once its key is set.
export default function GodRoamForm({ settings }: { settings: InstanceRoamSettings }) {
  const t = useTranslations('god.roam');
  const tCommon = useTranslations('common');
  const update = useUpdateInstanceRoamSettings();
  const form = useRoamAppForm(settings);
  const [enabled, setEnabled] = useState(settings.enabled);

  const dirty = enabled !== settings.enabled || form.dirty;

  async function save() {
    try {
      await update.mutateAsync({ enabled: enabled && form.complete, ...form.patch });
      form.reset();
      toast.success(t('saved'));
    } catch {
      // The failure already surfaced through the global mutation error toast. A key
      // Roam rejects comes back as a 400 with what it said.
    }
  }

  return (
    <GodSectionPage
      slug="roam"
      actions={
        <Button size="sm" onClick={() => void save()} disabled={!dirty || update.isPending}>
          {update.isPending ? tCommon('saving') : tCommon('save')}
        </Button>
      }
    >
      <SettingsSection
        title={t('app')}
        description={t(form.complete ? 'appConfigured' : 'appMissing')}
        action={
          <EnabledSwitch
            checked={enabled && form.complete}
            onChange={setEnabled}
            disabled={update.isPending || !form.complete}
          />
        }
      >
        <SettingsCard className="p-4">
          <RoamAppFields app={settings} form={form} />
        </SettingsCard>
      </SettingsSection>
    </GodSectionPage>
  );
}
