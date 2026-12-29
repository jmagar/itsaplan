import { useState } from 'react';

// Text the person is typing, kept in `drafts` past the screen it is typed on.
export function useDraft(drafts: Map<string, string>, key: string) {
  const [text, setText] = useState(() => drafts.get(key) ?? '');
  function change(next: string) {
    setText(next);
    if (next) drafts.set(key, next);
    else drafts.delete(key);
  }
  // Leaves what was typed while `sent` was on its way, also when the screen is gone by then.
  function clear(sent: string) {
    const now = (drafts.get(key) ?? '').trimStart();
    if (now.startsWith(sent)) change(now.slice(sent.length).trimStart());
  }
  return [text, change, clear] as const;
}
