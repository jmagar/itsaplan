'use client';

import WorkspaceRoamSection from '@/features/teams/components/workspace/WorkspaceRoamSection';
import { useRouteWorkspaceId } from '@/features/teams/hooks/useRouteWorkspaceId';

export default function Page() {
  const workspaceId = useRouteWorkspaceId();
  return workspaceId !== null && <WorkspaceRoamSection workspaceId={workspaceId} />;
}
