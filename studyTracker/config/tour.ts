/**
 * FIRST-VISIT TOUR
 * ----------------
 * Shown once per account, on the dashboard, the first time someone logs in
 * (see components/Tour.tsx). Edit the texts here, or add and remove stops.
 *
 * `target` is the part of the page to light up, as a CSS selector. A stop
 * without a target, or whose target is not on the page, shows in the middle.
 * `menu` opens the side menu, so that the names of the pages can be read.
 */
export type TourStop = { title: string; text: string; target?: string; menu?: boolean };

export const TOUR: TourStop[] = [
  {
    title: "Welcome aboard",
    text: "This is your own airport. Every week you study builds a plane, and the more hours you put in, the bigger it gets. Here is a quick look around.",
  },
  {
    title: "Start a session",
    text: "Press this when you start studying, and stop it when you are done. The ticket at its end lets you choose the course and the activity first.",
    target: ".page-head .start",
  },
  {
    title: "Your gate this week",
    text: "Your plane parks here after your first session. It grows from a small bush plane to a jumbo jet, then takes off on Sunday night. Every Monday, a new gate opens.",
    target: "#gate-hero",
  },
  {
    title: "Your airport",
    text: "Every week keeps its gate and its plane here, so your island fills up during the year.",
    target: '.nav a[href$="/airport"]',
    menu: true,
  },
  {
    title: "Your friends",
    text: "Add friends by username. You can see who is studying, fly to their gate, or study together in the friends' zone.",
    target: '.nav a[href$="/world"]',
    menu: true,
  },
  {
    title: "Your progress",
    text: "Analytics shows your hours by course, day and month. To begin, add your courses on the Courses page and set your goals in Settings.",
    target: '.nav a[href$="/analytics"]',
    menu: true,
  },
];
