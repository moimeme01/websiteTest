/**
 * WHAT'S NEW
 * ----------
 * Shown once, the first time the app opens after an update (see
 * components/WhatsNew.tsx). Add an entry at the top for each new version.
 * `art` picks the little illustration of a slide; `link` adds a button.
 */
export type NewsSlide = {
  title: string;
  text: string;
  art?: { kind: "planes"; models: string[]; war?: boolean } | { kind: "icon"; icon: "transition" | "arrive" | "war" | "hangar" | "stairs" | "pass" | "panel" };
  link?: { label: string; href?: string; event?: string };
};

export const WHATS_NEW: { version: string; title: string; slides: NewsSlide[] }[] = [
  {
    version: "3.8.0",
    title: "Version 3.8: say what you are studying",
    slides: [
      {
        title: "A boarding pass for your session",
        text: "The ticket at the end of Start session opens a boarding pass. Choose a course and an activity, or add new ones, then board. The summary at the end is already filled in. In a hurry? Start session still starts at once.",
        art: { kind: "icon", icon: "pass" },
      },
      {
        title: "On the roof of the terminal",
        text: "In focus mode, a panel comes out of the terminal roof with your course and activity. Click it to change them. Your friends see them too, when they visit you and on the Friends page. You can switch that off in the settings.",
        art: { kind: "icon", icon: "panel" },
        link: { label: "Open the settings", href: "/settings" },
      },
    ],
  },
  {
    version: "3.6.0",
    title: "Version 3.6: the ground crew learned to drive",
    slides: [
      {
        title: "Real routes around the plane",
        text: "Stairs, fuel trucks, loaders and baggage trains now steer, reverse and wait for each other. Nobody drives through the plane or the jet bridges any more.",
        art: { kind: "icon", icon: "stairs" },
      },
    ],
  },
  {
    version: "3.5.0",
    title: "Version 3.5: a real departure every Monday",
    slides: [
      {
        title: "You are the pilot",
        text: "When a new week starts, last week's plane leaves for good: push-back, taxi, line-up, take-off. Nothing moves until you press the button for the next step.",
        art: { kind: "planes", models: ["atr", "b737", "747-400"] },
      },
      {
        title: "Each step tells you about your week",
        text: "Hours worked, sessions, best day, longest session, main course, and a logbook that compares the week with all the others. You can replay it with the button under the gate.",
        art: { kind: "icon", icon: "transition" },
        link: { label: "See last week's departure", event: "airport:replay-transition" },
      },
    ],
  },
  {
    version: "3.4.0",
    title: "Version 3.4: your own island",
    slides: [
      {
        title: "Every island is different",
        text: "The rectangle is gone. There are 14 islands, with straits, lagoons, fjords, small islets, a volcano, lakes, harbours and beaches. Your account got one at random, and it stays yours.",
        art: { kind: "icon", icon: "transition" },
        link: { label: "See my island", href: "/airport" },
      },
      {
        title: "It grows with your terminals",
        text: "The land keeps its shape while you fill a terminal. When the next terminal opens, the island gets bigger, the runway gets longer, and a second runway is built.",
        art: { kind: "planes", models: ["atr", "b737", "747-400"] },
      },
      {
        title: "A follow-me car for whoever studies",
        text: "No more flag. When friends visit, a yellow follow-me car stands next to the plane of whoever is studying, with the live timer on its roof board. It is on the world map too.",
        art: { kind: "icon", icon: "arrive" },
        link: { label: "Open the world map", href: "/world" },
      },
    ],
  },
  {
    version: "3.3.0",
    title: "Version 3.3: see your friends' timers",
    slides: [
      {
        title: "Timers on the world map",
        text: "Each island now shows its owner's timer, second by second, while they study. The others show how many hours they studied today. The list under the map has a Today column too.",
        art: { kind: "planes", models: ["atr", "b737", "crj"] },
        link: { label: "Open the world map", href: "/world" },
      },
      {
        title: "A clearer sign that someone is studying",
        text: "The big banner on the plane is gone. When friends visit, whoever studies has a small flag with a book on the plane, and the name plate above it shows the course and the running timer.",
        art: { kind: "icon", icon: "arrive" },
      },
    ],
  },
  {
    version: "3.2.0",
    title: "Version 3.2: meet at one gate",
    slides: [
      {
        title: "You both want to visit each other?",
        text: "A plane is only in one place, so the first to take off is the visitor and the other stays home as the host. You both see the same gate, with your two planes and one chat. The dashboard also tells you when a friend is on the way.",
        art: { kind: "planes", models: ["b737", "atr", "crj"] },
        link: { label: "Open the world map", href: "/world" },
      },
    ],
  },
  {
    version: "3.1.0",
    title: "Version 3.1: a real departure for every plane",
    slides: [
      {
        title: "Finished a bigger plane? Watch it arrive",
        text: "The plane at your gate no longer changes during a session. When you save the session, the trucks clear the stand, a tug pushes the old plane back, it taxis to the runway and takes off. Then your new plane lands, parks and the ground crew gets to work.",
        art: { kind: "planes", models: ["atr", "crj", "b757"] },
        link: { label: "Watch it on the dashboard", event: "airport:replay-swap" },
      },
    ],
  },
  {
    version: "3.0.0",
    title: "Version 3: your friends have airports too",
    slides: [
      {
        title: "Fly to your friends",
        text: "The new Friends page is a map of the world with an island for each friend. Click one and your own plane of the week taxis to the runway, takes off and parks at the gate next to theirs.",
        art: { kind: "planes", models: ["cub", "crj", "747-400"] },
        link: { label: "Open the world map", href: "/world" },
      },
      {
        title: "Chat from plane to plane",
        text: "Once you are parked, messages appear above both planes. A STUDYING flag flies on a plane while its owner has a session running. Friends can land at your gate too: you see them on your dashboard. You choose what they can see in Settings → Account.",
        art: { kind: "planes", models: ["b737", "a380", "atr"] },
        link: { label: "Choose what friends see", href: "/settings?tab=Account" },
      },
      {
        title: "Everyone has an account, and sessions are safer",
        text: "Your sessions, courses and airport belong to your account. You stay logged in for 30 days after your last visit. A session keeps running if the connection drops, the page closes or you are logged out: log in again and it is still there.",
        art: { kind: "icon", icon: "hangar" },
      },
      {
        title: "Example friends to try it with",
        text: "Fourteen invented students are already your friends, each with their own courses, hours and blocus. They study at their own times and answer in the chat. The admin can remove them, manage accounts and download a backup on the Admin page.",
        art: { kind: "icon", icon: "arrive" },
      },
    ],
  },
  {
    version: "2.7.0",
    title: "Version 2.7: calendars you can read",
    slides: [
      {
        title: "Colours based on your own average",
        text: "The Analytics calendars are bigger, with months, weekdays and a legend. Light squares are days up to your average, dark squares are days with more than your average. Hover a day to see its hours, sessions or main course.",
        link: { label: "See the calendars", href: "/analytics" },
      },
    ],
  },
  {
    version: "2.6.0",
    title: "Version 2.6: your blocus leaves its mark",
    slides: [
      {
        title: "Blocus weeks stay military",
        text: "When a blocus is over, the airport goes back to peace, but the planes and gates of those weeks keep their military look: camouflaged side of the satellite, drab stand, sandbags and flag. It also works for past weeks and for weeks that were only partly in the blocus. If you remove a blocus from the settings, its past weeks are kept too.",
        art: { kind: "planes", models: ["m-trainer", "m-hercules", "m-eagle"], war: true },
        link: { label: "See the airport", href: "/airport" },
      },
    ],
  },
  {
    version: "2.5.0",
    title: "Version 2.5: war mode and a living gate",
    slides: [
      {
        title: "Blocus periods turn the airport into an air base",
        text: "Set your blocus periods in Settings → Airport, with your country and its army branches. During a blocus every week flies for a different branch: military planes of your level, crews in uniform, camouflage, roundels, sandbags and a drab war skin on the island, the gate and the hangar.",
        art: { kind: "planes", models: ["m-trainer", "m-eagle", "m-globemaster"], war: true },
        link: { label: "Set up a blocus", href: "/settings" },
      },
      {
        title: "25 military planes, from trainer to giant airlifter",
        text: "Each level has five military models drawn with the same detail as the airliners: trainers and spotters, tactical transports with rear ramps, jet fighters (twin tails, deltas, bubble canopies), early warning with a radar dome, tankers and bombers, then strategic airlifters. The gate fits them too: cockpit ladders, munitions trailers, ramps and forklifts.",
        art: { kind: "planes", models: ["m-hercules", "m-awacs", "m-delta"], war: true },
        link: { label: "See them in the hangar", href: "/settings?tab=Hangar" },
      },
      {
        title: "A new week moves the whole gate",
        text: "On Monday, last week's plane is pushed back and taxis away, its trucks drive off, the camera turns to the new gate, and the ground services park in its waiting area.",
        art: { kind: "icon", icon: "transition" },
        link: { label: "Replay it on the dashboard", event: "airport:replay-transition" },
      },
      {
        title: "Your plane arrives after the first session",
        text: "The stand stays empty until you save the first session of the week. Then the plane taxis in, and the stairs, fuel truck and loaders drive from the waiting area to it.",
        art: { kind: "icon", icon: "arrive" },
        link: { label: "Replay the arrival", event: "airport:replay-arrival" },
      },
    ],
  },
];
