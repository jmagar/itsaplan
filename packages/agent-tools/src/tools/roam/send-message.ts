import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { destinationFields, destinationOf, roamCall, threadField } from './client';

export const roamSendMessage: CustomToolEntry = {
  key: 'roam_send_message',
  effect: 'send',
  label: 'Roam Send Message',
  group: 'Messages',
  description:
    'Post a message to a Roam group, or to a member as a direct message from the bot. Give one of groupId, userId and chatId, or none for the configured default group. Pass threadTimestamp to reply in a thread. Returns the chat and the timestamp of the message.',
  scopes: ['chat:send_message'],
  inputSchema: z.object({
    ...destinationFields,
    text: z
      .string()
      .min(1)
      .describe('GitHub-flavored Markdown. <@id> mentions the member with that id.'),
    threadTimestamp: threadField,
  }),
  execute: async (credential, input) => {
    const data = await roamCall(
      credential,
      'chat.post',
      {
        ...destinationOf(credential, input),
        text: input.text,
        threadTimestamp: input.threadTimestamp,
        // Without it the answer has no timestamp to react or reply to.
        sync: true,
      },
      { post: true },
    );
    return { sent: true, chatId: data.chatId, timestamp: data.timestamp };
  },
};
