import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { roamCall, threadField } from './client';

export const roamAddReaction: CustomToolEntry = {
  key: 'roam_add_reaction',
  effect: 'write',
  label: 'Roam Add Reaction',
  group: 'Messages',
  description: 'Add an emoji reaction from the bot to a Roam message in a chat the bot is in.',
  scopes: ['chat:send_message'],
  inputSchema: z.object({
    chatId: z.string().min(1).describe('The chatId roam_get_messages or roam_send_message gave.'),
    timestamp: z.number().int().describe('The timestamp of the message.'),
    threadTimestamp: threadField,
    emoji: z.string().min(1).describe('Emoji name without colons, e.g. "thumbs_up".'),
  }),
  execute: async (credential, input) => {
    await roamCall(
      credential,
      'reaction.add',
      {
        chatId: input.chatId,
        timestamp: input.timestamp,
        threadTimestamp: input.threadTimestamp,
        name: String(input.emoji).replace(/^:|:$/g, ''),
      },
      { post: true },
    );
    return { added: true };
  },
};
