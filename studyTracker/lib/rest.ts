/** Breaks on the screen: the clock of the server and that of this device can differ. */
import type { Rest } from "./friends-zone";

let ahead: number | null = null;
/** An answer of the server just arrived with this break in it. */
export function hearRest(r: Rest | null | undefined) {
  if (!r) return;
  const d = r.until - r.left - Date.now();
  // A slow answer must not move the countdown.
  if (ahead === null || Math.abs(d - ahead) > 1500) ahead = d;
}
/** The end of the break on the clock of this device. */
export const endOf = (r: Rest) => r.until - (ahead ?? 0);
/** "09:42", or "1:09:42" from one hour. */
export function fmtLeft(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
}
