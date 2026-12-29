'use client';

import { useWorkspaceRoamSettingsQuery } from '@/services/workspaces.service';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceRoamForm from './WorkspaceRoamForm';

// Where the workspace's projects send Roam notifications: through the instance's API
// client set up in god mode, or through one of the workspace's own.
export default function WorkspaceRoamSection({ workspaceId }: { workspaceId: number }) {
  const settings = useWorkspaceRoamSettingsQuery(workspaceId).data;
  if (!settings) return <SectionPageSkeleton rows={2} />;
  return <WorkspaceRoamForm workspaceId={workspaceId} settings={settings} />;
}
