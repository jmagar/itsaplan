import { flushSync } from 'react-dom';

// Makes a change of the page that is seen as one movement of what carries the same
// `view-transition-name` before and after it. Where the browser has no view transitions, nobody
// looks, or the person wants less motion, the change is there at once.
export function morph(change: () => void): void {
  const still =
    !('startViewTransition' in document) ||
    document.hidden ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) return change();
  // Rejects when the next movement cuts this one short, whose change is made all the same.
  document.startViewTransition(() => flushSync(change)).ready.catch(() => {});
}
