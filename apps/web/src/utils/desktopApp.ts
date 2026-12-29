const OPENS_WITHIN_MS = 2500;

// Calls `onNothing` when a link that was just pressed opened no app. A browser does not tell, but
// the page keeps the focus then.
export function whenNoAppOpens(onNothing: () => void): void {
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('blur', stop);
  };
  const timer = setTimeout(() => {
    stop();
    onNothing();
  }, OPENS_WITHIN_MS);
  window.addEventListener('blur', stop);
}
