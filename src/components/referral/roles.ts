/*
 * Ambassadors (profiles.role = 'ambassador') don't invest or play: their app is the
 * ambassador home plus wallet, withdrawals and profile. The app layout uses these
 * helpers to pick the navigation and to send them home from every other route.
 */

export const AMBASSADOR_HOME = "/ambassador";
export const CUSTOMER_INVITE = "/invite";

/** The only app routes an ambassador keeps (everything else redirects to AMBASSADOR_HOME). */
const AMBASSADOR_ROUTES = [AMBASSADOR_HOME, "/wallet", "/withdraw", "/profile"];

function under(path: string, route: string): boolean {
  return path === route || path.startsWith(route + "/");
}

export function ambassadorMayVisit(path: string): boolean {
  return AMBASSADOR_ROUTES.some((route: string) => under(path, route));
}

export function isAmbassadorRoute(path: string): boolean {
  return under(path, AMBASSADOR_HOME);
}

/*
 * The role is read from the database on every visit; this per-device hint (keyed by
 * the user id, cleared on sign-out) only lets the right menu and redirect apply
 * before that read returns, so an ambassador never sees the investor dashboard flash.
 */
const HINT_KEY = "nx-role-hint";

export function readRoleHint(userId: string): string | null {
  try {
    const raw = window.localStorage.getItem(HINT_KEY);
    if (!raw) return null;
    const sep = raw.indexOf("|");
    if (sep < 0 || raw.slice(0, sep) !== userId) return null;
    return raw.slice(sep + 1) || null;
  } catch {
    return null;
  }
}

export function writeRoleHint(userId: string, role: string | null | undefined): void {
  try {
    if (role) window.localStorage.setItem(HINT_KEY, `${userId}|${role}`);
    else window.localStorage.removeItem(HINT_KEY);
  } catch {
    /* storage blocked: the hint is only a convenience */
  }
}

export function clearRoleHint(): void {
  try {
    window.localStorage.removeItem(HINT_KEY);
  } catch {
    /* ignore */
  }
}
