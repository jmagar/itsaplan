import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { destinationFields, destinationOf, roamCall, threadField } from './client';

interface RoamMessage {
  timestamp?: number;
  userId?: string;
  userType?: string;
  text?: string;
  contentType?: string;
  threadTimestamp?: number;
  replyCount?: number;
}

export const roamGetMessages: CustomToolEntry = {
  key: 'roam_get_messages',
  label: 'Roam Get Messages',
  group: 'Messages',
  description:
    'Read the latest messages of a Roam group or chat the bot is in, newest first. A message with replyCount above 0 starts a thread: pass its timestamp as threadTimestamp to read the replies.',
  scopes: ['chat:history'],
  inputSchema: z.object({
    ...destinationFields,
    threadTimestamp: threadField,
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Messages per page, 20 by default.'),
    after: z.string().optional().describe('Only messages after this ISO 8601 time.'),
    before: z.string().optional().describe('Only messages before this ISO 8601 time.'),
    cursor: z.string().optional().describe('nextCursor of the previous page.'),
  }),
  execute: async (credential, input) => {
    const data = await roamCall(credential, 'chat.history', {
      ...destinationOf(credential, input),
      threadTimestamp: input.threadTimestamp,
      limit: input.limit ?? 20,
      after: input.after,
      before: input.before,
      ascending: false,
      cursor: input.cursor,
    });
    return {
      // Absent for a direct message chat nobody has written in.
      chatId: data.chatId ?? null,
      messages: ((data.messages as RoamMessage[] | undefined) ?? []).map((m) => ({
        timestamp: m.timestamp,
        userId: m.userId ?? null,
        isBot: m.userType === 'bot',
        type: m.contentType ?? 'text',
        text: m.text ?? '',
        threadTimestamp: m.threadTimestamp ?? null,
        replyCount: m.replyCount ?? 0,
      })),
      nextCursor: data.nextCursor ?? null,
    };
  },
};
