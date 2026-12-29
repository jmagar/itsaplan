// Links that open in VML, the desktop app that comes with a Labby. A link names a page of it
// and does nothing there by itself.

// An issue's page as VML takes it: https, on the usual port. The whole address, since the same key
// can be another issue's on another tracker.
const ISSUE_PAGE =
  /^https:\/\/([a-z0-9.-]+\/(?:[\w-]+\/)?[\w-]+\/issue\/[A-Z][A-Z0-9]{0,9}-\d{1,7})$/;

const SESSION_URI = /^ahp-session:\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/;

export interface VmlLinks {
  issue: string;
  qa: string;
  // A new chat with the issue filled in and nothing sent.
  chat: string;
}

export function vmlLinks(page: string): VmlLinks | null {
  const at = ISSUE_PAGE.exec(page)?.[1];
  if (!at) return null;
  return { issue: `vml://issues/${at}`, qa: `vml://qa/${at}`, chat: `vml://chats/new/${at}` };
}

// The session itself, which goes on in VML where it stands here. VML finds the machine it runs
// on, and says so when it cannot reach it.
export function vmlSessionLink(uri: string): string | null {
  const id = SESSION_URI.exec(uri)?.[1];
  return id ? `vml://chats/${id}` : null;
}
