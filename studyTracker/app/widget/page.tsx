import type { Metadata } from "next";
import SafariTimer from "./SafariTimer";

export const metadata: Metadata = { title: "Airport · timer", referrer: "no-referrer", robots: { index: false } };

/** The timer for Safari, opened by "Show widget" in the app of the Home Screen (see lib/widget-key.ts). */
export default function WidgetPage() {
  return <SafariTimer />;
}
