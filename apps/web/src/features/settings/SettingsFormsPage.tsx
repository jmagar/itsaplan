'use client';

import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import SectionPageView from '@/components/common/page/SectionPageView';
import SettingsFormsTable from './components/forms/SettingsFormsTable';

// The channels the project takes requests by (/:team/:projectKey/settings/forms). This instance
// has the one of the agents.
export default function SettingsFormsPage() {
  const t = useTranslations('sections.channels');
  const text = useSettingsSectionText()('forms');
  const { project } = useShell();

  if (!project) return null;

  return (
    <SectionPageView title={text.label} description={text.description} docs="requests" wide>
      <SettingsFormsTable teamRef={project.project.teamRef} agentsHint={t('agentsHint')} />
    </SectionPageView>
  );
}
