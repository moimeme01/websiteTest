/** Breaks in the lounge of the friends' zone. */

/** The buttons of the question "How long is your break?" (minutes). */
export const BREAK_CHOICES = [5, 10, 15, 20, 30];
export const BREAK_DEFAULT = 10;
export const BREAK_MAX_MIN = 180;
/** Minutes that "+ 5 min" adds. */
export const BREAK_MORE = 5;
/** No answer this long after the end of the break: the plane flies home. */
export const BREAK_GRACE_MS = 5 * 60_000;

/** After a session: no answer to "Where to now?" this long, and the plane flies home. */
export const WHERE_MS = 2 * 60_000;
/** The page flies the plane home itself. When it can't (it was closed or sleeps), the server does it this much later. */
export const WHERE_LATE_MS = 20_000;
/** The form of the finished session is still open: the question comes after it, but the plane does not wait longer than this. */
export const UNSAVED_MS = 10 * 60_000;
