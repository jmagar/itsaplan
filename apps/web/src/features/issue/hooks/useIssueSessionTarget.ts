import { useMemo } from 'react';
import type { SessionIssue } from '@/context/agentSessionsContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import { issuePath } from '@/utils/paths';

// The issue as the agent sessions know it.
export function useIssueSessionTarget(
  project: ProjectDetail,
  issue: { id: number; identifier: string; sequenceNumber: number; archivedAt: string | null },
): SessionIssue {
  const { workspaceSlug, ref } = project.project;
  const canStart = usePermissions(project).can('work_items', 'edit') && !issue.archivedAt;
  const path = issuePath(workspaceSlug, ref, issue.sequenceNumber);
  const { id, identifier } = issue;
  return useMemo(() => ({ id, identifier, path, canStart }), [id, identifier, path, canStart]);
}
