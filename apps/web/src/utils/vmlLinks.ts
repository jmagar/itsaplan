// Links that open in VML, the desktop app that comes with a Labby. A link names a page of it
// and does nothing there by itself.

// The keys VML knows issues by.
const ISSUE_KEY = /^[A-Z][A-Z0-9]{0,9}-\d{1,7}$/;

const SESSION_URI = /^ahp-session:\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/;

export interface VmlLinks {
  issue: string;
  qa: string;
  job: string;
  // A new chat with the issue filled in and nothing sent.
  chat: string;
}

export function vmlLinks(identifier: string): VmlLinks | null {
  if (!ISSUE_KEY.test(identifier)) return null;
  return {
    issue: `vml://issues/${identifier}`,
    qa: `vml://qa/${identifier}`,
    job: `vml://jobs/${identifier}`,
    chat: `vml://chats/new/${identifier}`,
  };
}

// The session itself, which goes on in VML where it stands here. VML finds the machine it runs
// on, and says so when it cannot reach it.
export function vmlSessionLink(uri: string): string | null {
  const id = SESSION_URI.exec(uri)?.[1];
  return id ? `vml://chats/${id}` : null;
}
