/** VOICE MESSAGES at the friends' zone (see lib/voice.ts). */

/** Longest message, in seconds. */
export const VOICE_MAX_S = 20;
/** Erased from the server after this time. */
export const VOICE_KEEP_MS = 24 * 3_600_000;
/** Samples per second. A radio carries nothing above 4 kHz, so 8000 are enough: 16 KB per second. */
export const VOICE_RATE = 8000;
/** Played before each message. The one after it is made in lib/radio-voice.ts. */
export const VOICE_START = "/sounds/radio-start.mp3";
/** Loudness, 0 to 1: the start sound, the message and the end sound. */
export const VOICE_VOLUME = { start: 0.6, message: 0.7, end: 0.7 };
