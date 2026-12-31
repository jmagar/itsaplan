'use client';

import type { AgentAnalyticsScope } from '@/lib/api/endpoints/agentAnalytics';

// Below the panels of an agent dashboard, over the scope and the window it shows. This instance
// adds nothing there; a build renders its own panels.
export default function AgentAnalyticsExtras(_props: { scope: AgentAnalyticsScope; days: number }) {
  return null;
}
