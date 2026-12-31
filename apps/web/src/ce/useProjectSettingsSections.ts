'use client';

import { ClipboardList } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import type { SettingsSection } from '@/utils/settingsSections';
import SettingsFormsPage from '@/features/settings/SettingsFormsPage';

// This instance lists the core's project settings sections with the channels of requests after
// the webhooks, to the people who govern the project's settings. The hosted build returns the
// core's with its own added at any position, in a group of the core's or one of its own, or
// with one left out. `project` is null until the Shell has loaded it.
export default function useProjectSettingsSections(
  project: ProjectDetail | null,
  core: SettingsSection[],
): SettingsSection[] {
  const { isAdmin } = usePermissions(project);
  if (!isAdmin) return core;
  return insertAfter(core, 'webhooks', {
    slug: 'forms',
    icon: ClipboardList,
    resource: 'work_items',
    group: 'automation',
    Component: SettingsFormsPage,
  });
}

function insertAfter(sections: SettingsSection[], slug: string, section: SettingsSection) {
  const at = sections.findIndex((one) => one.slug === slug) + 1;
  return [...sections.slice(0, at), section, ...sections.slice(at)];
}
