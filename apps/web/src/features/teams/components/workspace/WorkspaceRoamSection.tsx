'use client';

import { useWorkspaceRoamSettingsQuery } from '@/services/workspaces.service';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceRoamForm from './WorkspaceRoamForm';

// Whether the workspace's projects send to Roam, and the team's own Roam bot for members who
// connected no Labby.
export default function WorkspaceRoamSection({ workspaceId }: { workspaceId: number }) {
  const settings = useWorkspaceRoamSettingsQuery(workspaceId).data;
  if (!settings) return <SectionPageSkeleton rows={2} />;
  return <WorkspaceRoamForm workspaceId={workspaceId} settings={settings} />;
}
