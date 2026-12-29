import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { roamCall } from './client';

interface RoamGroup {
  id?: string;
  name?: string;
  description?: string;
  accessMode?: string;
}

export const roamListGroups: CustomToolEntry = {
  key: 'roam_list_groups',
  label: 'Roam List Groups',
  group: 'Workspace',
  description:
    'List the groups of the Roam with their ids, or find one by name. The bot posts to any public group and to the private groups it is in, and reads only the groups it is in.',
  scopes: ['group:read'],
  inputSchema: z.object({
    query: z.string().optional().describe('Only groups whose name matches.'),
    limit: z.number().int().min(1).max(100).optional().describe('Groups per page, 50 by default.'),
    cursor: z.string().optional().describe('nextCursor of the previous page.'),
  }),
  execute: async (credential, input) => {
    const data = await roamCall(credential, 'group.list', {
      query: input.query,
      limit: input.limit ?? 50,
      cursor: input.cursor,
    });
    return {
      groups: ((data.groups as RoamGroup[] | undefined) ?? []).map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description || null,
        isPrivate: g.accessMode === 'private',
      })),
      nextCursor: data.nextCursor ?? null,
    };
  },
};
