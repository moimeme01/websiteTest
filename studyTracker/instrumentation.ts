/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startDiary } = await import("./lib/diary");
  startDiary();
  const { startBreakAlerts } = await import("./lib/lounge");
  startBreakAlerts();
}
