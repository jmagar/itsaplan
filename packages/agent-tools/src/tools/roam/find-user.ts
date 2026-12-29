import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { roamCall } from './client';

export const roamFindUser: CustomToolEntry = {
  key: 'roam_find_user',
  label: 'Roam Find User by Email',
  group: 'Workspace',
  description:
    'Find a member of the Roam by email. Their id is what roam_send_message takes as userId for a direct message, and what <@id> mentions.',
  scopes: ['user:read', 'user:read.email'],
  inputSchema: z.object({
    email: z.string().email().describe('The email of the member.'),
  }),
  execute: async (credential, input) => {
    const user = await roamCall(credential, 'user.info', { email: input.email });
    return { id: user.id, name: user.name ?? null, jobTitle: user.jobTitle ?? null };
  },
};
