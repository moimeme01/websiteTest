/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startVoiceCleaner } = await import("./lib/voice");
  startVoiceCleaner();
  const { startBreakAlerts } = await import("./lib/lounge");
  startBreakAlerts();
}
