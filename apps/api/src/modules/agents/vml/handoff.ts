// The dev handoff: how a developer says to check a change, in the block the team's notification
// worker writes into an issue's description. VML reads the same one.

const START = '<!-- notification-worker:linear-dev-handoff:start';
const HISTORY = '<!-- notification-worker:linear-dev-handoff-history:start';

export interface Handoff {
  developer: string;
  build: string;
}

const NAME_MAX = 80;
export const cutName = (text: string) => text.trim().slice(0, NAME_MAX);

const field = (block: string, name: string) =>
  cutName(new RegExp(`^\\*\\*${name}:\\*\\* *(.*)$`, 'm').exec(block)?.[1] ?? '');

// The handoff that stands. Earlier ones are kept below it.
export function handoffIn(description: string): Handoff | null {
  const current = description.split(HISTORY)[0]!;
  const at = current.indexOf(START);
  if (at < 0) return null;
  const block = current.slice(at);
  return { developer: field(block, 'Developer'), build: field(block, 'Build/channel') };
}

export interface IssueLink {
  key: string;
  url: string;
}

const ISSUE_LINK = /https?:\/\/[^\s<>()[\]"'`]+?\/issue\/([A-Z][A-Z0-9]*-\d+)(?![\w-])/g;
const MAX_LINKS = 5;

// The issues the text links to. Only a link names one: the same key can be another issue's on
// another tracker.
export function linkedIssues(text: string): IssueLink[] {
  const byUrl = new Map(
    [...text.matchAll(ISSUE_LINK)].map(([url, key]) => [url, { key: key!, url }] as const),
  );
  return [...byUrl.values()].slice(0, MAX_LINKS);
}
