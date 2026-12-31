'use client';

import type { ToolSourceEntry } from '@/features/teams/types/toolSource';

const NONE: ToolSourceEntry[] = [];

// This instance defines no tools of its own. The hosted build returns its own sources.
export default function useToolSources(): ToolSourceEntry[] {
  return NONE;
}
