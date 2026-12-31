/**
 * WHAT'S NEW
 * ----------
 * Shown once, the first time the app opens after an update (see
 * components/WhatsNew.tsx). The texts and the examples are those of the version
 * gallery (config/version-gallery.ts), so a new version is written once.
 *
 * `version` is the version in package.json that opens the panel, `gallery` the
 * version of the gallery to show. Add a line at the top for each new version; a
 * version without a line shows nothing.
 */
export const WHATS_NEW: { version: string; gallery: string }[] = [
  { version: "4.7.0", gallery: "4.7" },
  { version: "4.6.1", gallery: "4.6" },
  { version: "4.6.0", gallery: "4.6" },
  { version: "4.5.1", gallery: "4.5" },
  { version: "4.5.0", gallery: "4.5" },
  { version: "4.4.1", gallery: "4.4" },
  { version: "4.4.0", gallery: "4.4" },
  { version: "4.3.0", gallery: "4.3" },
  { version: "4.2.0", gallery: "4.2" },
  { version: "4.1.1", gallery: "4.1" },
  { version: "4.1.0", gallery: "4.1" },
  { version: "4.0.0", gallery: "4.0" },
  { version: "3.10.0", gallery: "3.10" },
  { version: "3.9.0", gallery: "3.9" },
  { version: "3.8.1", gallery: "3.8" },
];
