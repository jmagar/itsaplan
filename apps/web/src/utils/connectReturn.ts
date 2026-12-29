import { accountPath } from '@/utils/accountSections';

// The page a connection to another service, such as Slack or Labby, started on. The service sends
// the user back to its connect page in the same tab, so the tab's session storage carries it across.
const KEY = 'account-connect-return';

export function rememberConnectReturn(): void {
  try {
    window.sessionStorage.setItem(KEY, window.location.pathname);
  } catch {
    // Storage unavailable (private mode): connectReturnPath falls back to the Accounts page.
  }
}

export function connectReturnPath(): string {
  try {
    const path = window.sessionStorage.getItem(KEY);
    // Two slashes would leave for another site.
    if (path && /^\/(?!\/)/.test(path)) return path;
  } catch {
    // Storage unavailable (private mode): fall through to the Accounts page.
  }
  return accountPath('accounts');
}
