/**
 * ACCOUNTS: how long you stay logged in
 * -------------------------------------
 * The login is a random token in a cookie. Its life starts again every time
 * you use the app, so an open page never logs you out: it checks in every
 * minute while a session runs.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** "Keep me logged in" ticked: logged out after this long WITHOUT opening the app. */
export const LOGIN_IDLE_MS = 30 * DAY;
/** Box not ticked (shared computer): also gone when the browser closes. */
export const LOGIN_IDLE_SHORT_MS = 24 * HOUR;
/** Whatever happens, ask for the password again after this long. */
export const LOGIN_MAX_MS = 180 * DAY;
/** A login never expires in the middle of a study session: extra time while the timer runs. */
export const LOGIN_GRACE_MS = 24 * HOUR;

/** Wrong passwords allowed per account and per network address, in the window below. */
export const MAX_TRIES = 8;
export const TRIES_WINDOW_MS = 15 * 60_000;

export const MIN_PASSWORD = 8;

/** Forgotten password: how long the code from the admin works. It works once. */
export const RESET_CODE_MS = 24 * HOUR;
/** A request the admin does not answer ends after this. */
export const RESET_OPEN_MS = 3 * DAY;
/** Wrong codes allowed before the code stops working. */
export const RESET_TRIES = 10;

/** Page closed for longer than this while the timer ran: ask if the time counts. */
export const AWAY_ASK_MS = 10 * 60_000;
