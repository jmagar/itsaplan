import type { Integration } from '../../types';
import { roamSendMessage } from './send-message';
import { roamGetMessages } from './get-messages';
import { roamAddReaction } from './add-reaction';
import { roamListGroups } from './list-groups';
import { roamFindUser } from './find-user';
import { verifyRoam } from './verify';

// Roam (ro.am), the virtual office: the bot of an API client of one Roam. One credential is
// one Roam; two are two credentials.
export const roam: Integration = {
  key: 'roam',
  label: 'Roam',
  description: 'Posts and reads messages in a Roam virtual office through your API client.',
  credentialSchema: [
    {
      key: 'apiKey',
      label: 'API key',
      type: 'secret',
      required: true,
      placeholder: 'rmk-…',
      help: 'In Roam, open Roam Administration → Developer → Add ApiClient and choose API key. Give the API client the scopes listed by the tools you use, and add its bot to the groups it reads.',
    },
    {
      key: 'defaultGroup',
      label: 'Default group ID',
      type: 'string',
      required: false,
      help: 'Used when the agent names no group, member or chat. The Roam List Groups tool returns the ids.',
    },
  ],
  website: 'https://ro.am',
  verify: verifyRoam,
  tools: [roamSendMessage, roamGetMessages, roamAddReaction, roamListGroups, roamFindUser],
};
