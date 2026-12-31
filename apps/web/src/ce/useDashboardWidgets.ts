'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';

// This instance offers the core's widgets. The hosted build and Pro return them with kinds of
// their own; `project` is the dashboard's.
export default function useDashboardWidgets(
  core: WidgetKind[],
  _project: ProjectDetail,
): WidgetKind[] {
  return core;
}
