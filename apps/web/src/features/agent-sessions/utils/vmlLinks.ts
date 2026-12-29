// Links that open in VML, the desktop app that comes with a Labby. A link names a page of it
// and does nothing there by itself.

// The keys VML knows issues by.
const ISSUE_KEY = /^[A-Z][A-Z0-9]{0,9}-\d{1,7}$/;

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
