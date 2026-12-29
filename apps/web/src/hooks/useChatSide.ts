import { useCallback, useEffect, useState } from 'react';

const KEY = 'aiChat:side';

// Whose agents the chat tab shows to a person with a Labby: that Labby's, or the project's.
export type ChatSide = 'labby' | 'project';

// `asked`: a page asked for a chat with an agent of the project, which is on that side.
export function useChatSide(asked: boolean) {
  const [side, setShown] = useState<ChatSide>('labby');

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === 'project') setShown('project');
    } catch {
      // Storage unavailable (private mode): it starts with the Labby.
    }
  }, []);

  useEffect(() => {
    if (asked) setShown('project');
  }, [asked]);

  const setSide = useCallback((next: ChatSide) => {
    setShown(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage unavailable (private mode / quota); it still changes.
    }
  }, []);

  return { side, setSide };
}
