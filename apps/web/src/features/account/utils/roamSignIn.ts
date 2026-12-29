// Whether the sign-in to Labby that is under way was started to connect Roam, which then follows
// it. It crosses Labby's page in the tab's session storage.
const KEY = 'labby-sign-in-for-roam';

export function rememberRoamSignIn(): void {
  try {
    window.sessionStorage.setItem(KEY, '1');
  } catch {
    // Storage unavailable (private mode): the user presses Connect once more.
  }
}

export function takeRoamSignIn(): boolean {
  try {
    const wanted = window.sessionStorage.getItem(KEY) !== null;
    window.sessionStorage.removeItem(KEY);
    return wanted;
  } catch {
    return false;
  }
}
