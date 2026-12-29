import { z } from 'zod';
import type { ToolConfig } from '../../types';

// Roam API v1 client for the API key of an API client. A failure carries its code in the
// body, turned into a message a person can act on: a tool error goes straight to the model.

const API = 'https://api.ro.am/v1';
// The dated version of the API the tools are written for.
const VERSION = '2026-12-11';

export interface RoamResponse {
  error?: string;
  // The scopes a missing_scope answer asks for, any of which is enough.
  needed?: string[];
  nextCursor?: string;
  [key: string]: unknown;
}

const HINTS: Record<string, string> = {
  not_in_chat: 'Add the bot to the group in Roam first.',
  not_in_group: 'Add the bot to the group in Roam first.',
  group_not_found: 'Check the group id. A private group is visible only once the bot is in it.',
  user_not_found: 'No member of the Roam has this email or id.',
  invalid_token: 'The API key is not valid. Update the credential.',
  token_revoked: 'The API key was revoked. Update the credential.',
};

export function roamHeaders(credential: ToolConfig): Record<string, string> {
  return {
    authorization: `Bearer ${String(credential.apiKey ?? '')}`,
    'roam-version': VERSION,
  };
}

// Calls a method. A write is posted as JSON; a read goes as GET with the arguments in the
// query string.
export async function roamCall(
  credential: ToolConfig,
  method: string,
  args: Record<string, unknown>,
  { post = false }: { post?: boolean } = {},
): Promise<RoamResponse> {
  let res: Response;
  if (post) {
    res = await fetch(`${API}/${method}`, {
      method: 'POST',
      headers: { ...roamHeaders(credential), 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
  } else {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(args)) {
      if (value !== undefined && value !== '') query.set(key, String(value));
    }
    res = await fetch(`${API}/${method}?${query}`, { headers: roamHeaders(credential) });
  }
  const body = (await res.json().catch(() => ({}))) as RoamResponse;
  if (res.ok) return body;
  if (res.status === 429) {
    const wait = res.headers.get('retry-after');
    throw new Error(
      `Roam ${method} is rate limited.${wait ? ` Retry after ${wait} seconds.` : ''}`,
    );
  }
  const code = body.error ?? `HTTP ${res.status}`;
  const hint =
    code === 'missing_scope' && body.needed?.length
      ? `Add the ${body.needed[0]} scope to the API client in Roam.`
      : HINTS[code];
  throw new Error(`Roam ${method} failed: ${code}.${hint ? ` ${hint}` : ''}`);
}

// Where a message goes or is read from.
export const destinationFields = {
  groupId: z.string().optional().describe('The id of a group, from roam_list_groups.'),
  userId: z
    .string()
    .optional()
    .describe('The id of a member, from roam_find_user, for a direct message with the bot.'),
  chatId: z.string().optional().describe('The id of a chat another Roam tool returned.'),
};

// Roam takes exactly one destination.
export function destinationOf(credential: ToolConfig, input: Record<string, unknown>) {
  const { groupId, userId, chatId } = input;
  const given = [groupId, userId, chatId].filter(Boolean);
  if (given.length > 1) throw new Error('Give only one of groupId, userId and chatId.');
  if (chatId) return { chatId };
  if (userId) return { userIds: [String(userId)] };
  const group = groupId || credential.defaultGroup;
  if (!group) throw new Error('No group, member or chat given and no default group configured.');
  return { groupId: String(group) };
}

export const threadField = z
  .number()
  .int()
  .optional()
  .describe('The timestamp of the message that starts the thread.');
