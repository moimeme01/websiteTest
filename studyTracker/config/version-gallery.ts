/**
 * VERSION GALLERY: every new feature, before and now
 * --------------------------------------------------
 * Shown on the Admin page, in the Versions tab. The examples are recordings
 * of the real old versions, all with the same invented data. The files are in
 * public/versions/<version>/, and their sizes in config/version-media.json.
 *
 * To add a version: put its files there, add their sizes, then add an entry at
 * the top of VERSIONS. "menu" means menu-before and menu-now; a feature that
 * did not exist before says so in `missing` and only needs menu-now.
 */
import sizes from "./version-media.json";

/** An example that runs on the current code, with junk data (see lib/recap-demo.ts). */
export type LiveKind = "departure" | "arrive" | "swap";

export type VersionFeature = {
  title: string;
  /** Its short name on the tabs of the "What's new" panel. */
  tab?: string;
  /** What changed. */
  text: string;
  /** Names of the examples. The first one is shown; the others have a button. */
  examples: { name: string; label?: string; /** Another "before" than <name>-before. */ before?: string }[];
  /** There is no "before": say what the app did instead. */
  missing?: string;
  live?: LiveKind;
  /** Where to find it in the app. */
  href?: { label: string; to: string };
};

export type Version = {
  version: string;
  /** The version shown as "before". */
  previous?: string;
  title: string;
  features: VersionFeature[];
  /** Small changes without an example. */
  also?: string[];
};

export type Media = { src: string; width: number; height: number; video: boolean; /** A picture of the end of a film, shown when films do not start by themselves. */ poster?: string };

/** The recording of an example, or null when the file is not in version-media.json. */
export function mediaOf(version: string, name: string, side: "before" | "now"): Media | null {
  for (const ext of ["mp4", "webp"]) {
    const src = `${version}/${name}-${side}.${ext}`;
    const size = (sizes as Record<string, number[]>)[src];
    if (size) return { src: `/versions/${src}`, width: size[0], height: size[1], video: ext === "mp4", poster: ext === "mp4" && `${version}/${name}-${side}.webp` in sizes ? `/versions/${version}/${name}-${side}.webp` : undefined };
  }
  return null;
}

const one = (name: string) => [{ name }];

export const VERSIONS: Version[] = [
  {
    version: "4.7",
    previous: "4.6",
    title: "A paint shop, logbooks and islands that stay",
    features: [
      {
        title: "Paint your own plane",
        tab: "Paint shop",
        text: "Click your plane at the gate. Wear the colours of one of the 20 biggest airlines, or make your own: mix colours, choose a finish, a pattern and stripes, and place stickers and text where you want. Your friends see your paint too. During a blocus your plane keeps its army paint.",
        examples: [
          { name: "paint", label: "The paint shop" },
          { name: "stickers", label: "The stickers" },
          { name: "gate", label: "At your gate" },
        ],
        missing: "The airline of your plane was picked at random each week.",
        href: { label: "Open the dashboard", to: "/" },
      },
      {
        title: "Every day has a page in the logbook",
        tab: "Logbook",
        text: "Click the small book next to the radio, at the friends' zone. At midnight a new page is written: the hours of you and your friends, who studied the most, the longest session, the most messages, and a short recap of the radio. The best student of the day wears a crown. The recap is made on the server of this site by counting words, without any AI. You only read about messages that you could hear yourself.",
        examples: one("logbook"),
        missing: "The day was gone at midnight.",
        href: { label: "Fly to the friends' zone", to: "/world" },
      },
      {
        title: "A private island that stays",
        tab: "Islands that stay",
        text: "Start session, Private island, Keep this island: give it a name and choose who may come. It stays when everybody has left. You invite a friend once; after that they fly there when they like. Each of these islands has its own logbook, about its own people and what they studied there. Only its owner invites and removes people.",
        examples: [
          { name: "keep", label: "A new island" },
          { name: "island", label: "Its own logbook" },
        ],
        missing: "A private island was gone when the last person left.",
        href: { label: "Open the map", to: "/world" },
      },
    ],
    also: [
      "What you hear on the tower radio stays there until midnight, voice messages included, also when you leave and come back.",
      "The lounge radio keeps its messages until midnight too. The next time, it starts with a short recap of the last day you were there.",
      "The radio of an island starts closed, as the small walkie-talkie. Click it to open it.",
      "On an island with friends, the username hangs under the name of each plane.",
      "On the Admin page, each account shows its number of friends.",
      "Settings has the classic icon with two gears.",
    ],
  },
  {
    version: "4.6",
    previous: "4.5",
    title: "Private islands and photo postcards",
    features: [
      {
        title: "Study on a private island",
        tab: "Private island",
        text: "Start session now has a third card. Give a seat to each friend you want with you and take off: they get an invitation at once. Only the people you invite see the island on their map. It has its own radio and lounge, and it disappears when the last person leaves.",
        examples: [
          { name: "pass", label: "The seats" },
          { name: "map", label: "On your map" },
          { name: "island", label: "On the island" },
        ],
        missing: "Everybody studied together at the friends' zone.",
        href: { label: "Start a session", to: "/" },
      },
      {
        title: "Invited while you are on a private island",
        tab: "Two choices",
        text: "A friend invites you while your plane is on a private island: leave and join them, or invite them to your island. If you leave, choose where to meet: a new private island or the friends' zone. When your friend has to move too, both planes take off once they accept. Your timer keeps running.",
        examples: [
          { name: "invited", label: "The invitation" },
          { name: "where", label: "Where to meet" },
        ],
        missing: "There were no private islands.",
      },
      {
        title: "A postcard with your own island",
        tab: "Postcard",
        text: "The postcard for a friend without an account now has a photo of your island and your plane of the week. In Messenger and other apps, the link shows the card as its picture.",
        examples: one("postcard"),
        href: { label: "Invite a friend", to: "/world" },
      },
      {
        title: "Zoom on the departure map",
        tab: "Zoom",
        text: "Zoom in on the world until you see the codes of the airports, then click the one you start from. You can also drag the map and pinch it.",
        examples: one("zoom"),
        missing: "You had to click a country first.",
        href: { label: "Choose your departure", to: "/settings?tab=Session" },
      },
    ],
    also: [
      "An invitation also shows while your plane is on another island.",
      "4.6.1: a badge with a cup and the time left stands over the plane of everybody on a break.",
      "4.6.1: after a session on an island you choose the lounge, home or a new session. Without an answer your plane flies home after 2 minutes.",
      "4.6.1: at the friends' zone, voice messages wait in the radio until you press play. On private islands and in the lounge they can still play by themselves.",
    ],
  },
  {
    version: "4.5",
    previous: "4.4",
    title: "Postcards, and a lounge of its own",
    features: [
      {
        title: "Invite friends who are not here yet",
        tab: "Postcard",
        text: "Write a few words on a postcard and share it by message or mail. It holds your link and the invite code, and the link opens the sign-up form with the code filled in. You find it in Invite friends at the friends' zone, and on the Friends page.",
        examples: [
          { name: "postcard", label: "The postcard" },
          { name: "list", label: "In Invite friends" },
        ],
        missing: "You had to ask the admin for the code and write the message yourself.",
        href: { label: "Invite a friend", to: "/world" },
      },
      {
        title: "The lounge has its own radio",
        tab: "Lounge radio",
        text: "What you write or say in the lounge stays among the people on a break, and you don't hear the gates. When you leave the lounge, its messages are gone for you, and a new break starts with an empty radio.",
        examples: [
          { name: "lounge", label: "In the lounge" },
          { name: "gates", label: "At the gates" },
        ],
        missing: "Everybody at the friends' zone got the messages of the lounge.",
        href: { label: "Go to the friends' zone", to: "/world" },
      },
      {
        title: "Forgot your password?",
        tab: "Password",
        text: "Ask for a code on the login page. The person who runs the site checks that it is really you, then the code arrives by email. It works once, for 24 hours, and you choose a new password with it.",
        examples: one("forgot"),
        missing: "You had to find the admin yourself.",
      },
    ],
  },
  {
    version: "4.4",
    previous: "4.3",
    title: "A lounge for your breaks",
    features: [
      {
        title: "Take a break in the lounge",
        tab: "Lounge",
        text: "Stop your session at the friends' zone and choose: the lounge or home. In the lounge, you say how long your break is, and the departure board counts down for everybody. At the end you hear a sound: start again, take 5 more minutes or fly home. Without an answer, your plane flies home after 5 minutes.",
        examples: [
          { name: "lounge", label: "The lounge" },
          { name: "break", label: "Your break time" },
        ],
        missing: "Your plane waited at the gate and nothing told you when to start again.",
        href: { label: "Go to the friends' zone", to: "/world" },
      },
      {
        title: "Alerts, also with the app closed",
        tab: "Alerts",
        text: "Your device tells you when your break is over or a friend invites you, even when the app is closed. Allow it once on each device. On an iPad or iPhone, add the site to the Home Screen first: Settings shows how.",
        examples: one("alerts"),
        missing: "You had to keep the page open.",
        href: { label: "Allow alerts", to: "/settings?tab=Session#alerts" },
      },
      {
        title: "Change place during a session",
        tab: "Transfer",
        text: "Started alone in the hangar? Fly to friends takes you to their island, and Fly to hangar brings you back. The timer keeps running.",
        examples: one("transfer"),
        missing: "You had to stop your session first.",
      },
      {
        title: "Invite your friends",
        tab: "Invite",
        text: "Ask friends to join you with the yellow button at the friends' zone: they get a boarding pass with Join. You also get one when a friend flies to your gate.",
        examples: one("invite"),
        missing: "You had to tell your friends yourself.",
        href: { label: "Go to the friends' zone", to: "/world" },
      },
      {
        title: "Your army's flag, with its real colours",
        tab: "Flags",
        text: "During a blocus, the flags have the right order and direction, and fade on the tail of the plane. You see a preview while you choose the colours.",
        examples: one("flags"),
        missing: "The stripes were always vertical, without a preview.",
        href: { label: "Choose my flag", to: "/settings?tab=Airport" },
      },
    ],
    also: [
      "Zoom on the friends' island with the plus and minus buttons, or pinch. Drag to move around.",
      "At the friends' zone, point at your own plane to choose or change your course.",
      "The closed Tower radio is a walkie-talkie, and the Talk button says how to use it.",
      "On the friends map, the routes start and end at the ends of the runways.",
      "The button back to your plane only shows while your plane is away or a session runs.",
      "In the app of the iPad's Home Screen, Show widget opens the floating timer in Safari.",
    ],
  },
  {
    version: "4.3",
    previous: "4.2",
    title: "Your voice, a journey and a small timer",
    features: [
      {
        title: "Voice messages at the campfire",
        tab: "Voice",
        text: "Hold the microphone of the Tower radio and talk, for up to 20 seconds. Everybody at the campfire or the terminal hears you like on a real radio, and a small wave shows over your plane. Messages stay on the server of this site and are erased after 24 hours. You choose if you want to send and to hear them.",
        examples: one("voice"),
        missing: "You could only write on the radio.",
        href: { label: "Switch it on", to: "/settings?tab=Session" },
      },
      {
        title: "Fly from a real airport while you study",
        tab: "Journey",
        text: "Choose where you leave from on the map of the world, and how often you want to reach an airport. Each one is as far as a real plane could be after that time: from Bologna, Charleroi takes about 1h45.",
        examples: [
          { name: "map", label: "Choose your airport" },
          { name: "group", label: "With friends" },
          { name: "focus", label: "In the hangar" },
        ],
        missing: "The timer only showed the time.",
        href: { label: "Choose my airport", to: "/settings?tab=Session" },
      },
      {
        title: "A small timer on top of your other apps",
        tab: "Widget",
        text: "A little runway with your clock stays on top while you work in other apps. One button hides it, and Show widget brings it back. On a phone or a tablet it is a floating video, where the browser allows it.",
        examples: one("widget"),
        missing: "You had to come back to this page to see the time.",
        href: { label: "Switch it on", to: "/settings?tab=Session" },
      },
    ],
    also: ["All of this is off until you switch it on in Settings, in the new Session tab."],
  },
  {
    version: "4.2",
    previous: "4.1",
    title: "Yellow routes on your island",
    features: [
      {
        title: "Yellow routes, from the runway to each gate",
        tab: "Yellow routes",
        text: "One yellow line leaves the runway, goes around the terminal and comes back to the runway. It only splits in front of each gate. The satellites are wider, the planes have more room, and every plane follows the arrows without touching another one.",
        examples: one("routes"),
        href: { label: "See my airport", to: "/airport" },
      },
      {
        title: "A flight that looks real",
        tab: "The flight",
        text: "The flight is drawn sharp and closer. The plane lifts its nose at take-off, leans in the turns, folds its wheels and flies between real clouds. It leaves the ground before the end of the runway and lands after its start, also at the friends' zone.",
        examples: one("flight"),
        href: { label: "Fly to a friend", to: "/world" },
      },
      {
        title: "Terminals in a triangle",
        tab: "Terminals",
        text: "The second terminal opens next to the first one, and the third closes a triangle. One yellow line goes around all of them.",
        examples: one("terminals"),
      },
    ],
    also: ["Your plane no longer stays at its gate while it is flying.", "On the two islands with a strait, each yellow line crosses the water on its own bridge.", "The volcano and one mountain moved, so they no longer stand in the way of the planes."],
  },
  {
    version: "4.1",
    previous: "4.0",
    title: "Talk at the friends' zone",
    features: [
      {
        title: "Back to the dashboard from the campfire (4.1.1)",
        tab: "Dashboard button",
        text: "At the friends' zone, press Dashboard or Esc to see all your pages again. Your session goes on and your plane stays there. The button with the four corners, at the top right of each page, brings you back.",
        examples: one("dashboard"),
      },
      {
        title: "The tower radio",
        tab: "Tower radio",
        text: "Everybody at the friends' zone hears you on the tower radio, and your words appear over your plane. Each person has one colour: on the radio, over their plane, and by the campfire. You only hear what is said while you are there.",
        examples: [{ name: "radio", label: "Day" }, { name: "evening", label: "Evening" }],
        missing: "At the friends' zone you could not talk to each other.",
        href: { label: "Open the friends map", to: "/world" },
      },
      {
        title: "The same radio when you visit a friend",
        tab: "Friends chat",
        text: "The chat between two gates is a tower radio too, with the colour of each plane.",
        examples: one("chat"),
      },
      {
        title: "The airport grows with you",
        tab: "Airport grows",
        text: "One plane, one building. Each other person adds a pavilion, and in the evening a flame of their own colour. It grows when their plane touches the runway, and goes when they take off.",
        examples: [{ name: "grow", label: "Terminal" }, { name: "flames", label: "Campfire" }],
        missing: "The terminal and the campfire had the same size for one person or for twelve.",
      },
      {
        title: "A queue in the sky",
        tab: "Landing queue",
        text: "When several people fly to the zone at the same moment, one plane lands at a time. The others circle over the zone, and you see who lands next.",
        examples: one("queue"),
        missing: "Planes that came together were not shown while they waited.",
      },
      {
        title: "A real flight home",
        tab: "Flight home",
        text: "On the way back from the zone the plane slid sideways and even backwards. Now it climbs, turns, and lines up with your runway.",
        examples: one("home"),
      },
    ],
    also: ["Admins can hide the AI friends for everybody, and show them again. Nothing is erased."],
  },
  {
    version: "4.0",
    previous: "3.10",
    title: "Study together",
    features: [
      {
        title: "Your friends have started",
        tab: "Friends studying",
        text: "When a friend starts a session, their boarding pass slides in with the course, and Visit flies you to them. The bell next to Start session keeps the ones you missed. You can switch this off in Settings, Account.",
        examples: one("notify"),
        missing: "Nothing told you that a friend had started.",
      },
      {
        title: "The friends' zone",
        tab: "Friends' zone",
        text: "When you start a session, choose the hangar, or an airport you share with your friends and their friends. Everybody has a gate, up to 12 planes. When the sun sets where you are, the terminal makes way for a campfire. Visit a friend who is in a group and you are invited to join.",
        examples: [{ name: "zone", label: "Day" }, { name: "campfire", label: "Evening" }],
        missing: "You could only visit one friend at a time.",
        href: { label: "See it on the map", to: "/world" },
      },
      {
        title: "An information desk",
        tab: "Support",
        text: "The new Support page sends your question, a problem or an idea by email. The answer comes to your own mailbox.",
        examples: one("support"),
        missing: "There was no way to ask for help in the app.",
        href: { label: "Open Support", to: "/support" },
      },
      {
        title: "Holidays",
        text: "Give your holidays in Settings, Airport. A holiday week without study no longer leaves a wreck: the gift express takes your gate in winter, and a seaplane with its own lagoon in summer.",
        examples: [{ name: "holiday", label: "Winter" }, { name: "summer", label: "Summer" }],
        missing: "A week without study always left a wreck, also in the holidays.",
        href: { label: "Add my holidays", to: "/settings?tab=Airport" },
      },
      {
        title: "Long course names stay readable",
        tab: "Course names",
        text: "On the graphs, long names ran over each other. They are now slanted and shortened, and the full name shows when you point at the bar.",
        examples: one("names"),
      },
    ],
    also: ["Your plane finds a better way around the parked planes when it leaves your island."],
  },
  {
    version: "3.10",
    previous: "3.9",
    title: "A tour for newcomers",
    features: [
      {
        title: "The first visit starts with a tour",
        text: "New accounts landed on an empty dashboard. Now six short stops show how to start a session, the gate, the airport, the friends and the graphs. It comes once per account, and Skip closes it. You can see it again from Settings, Profile.",
        examples: one("tour"),
        missing: "No tour: a new account opened on the empty dashboard.",
        href: { label: "Show me the tour", to: "/?tour=1" },
      },
    ],
  },
  {
    version: "3.9",
    previous: "3.8",
    title: "Graphs that move",
    features: [
      {
        title: "Your hours climb after a session",
        tab: "After a session",
        text: "The numbers and graphs of the dashboard jumped to their new value. Now the hours count up and the dial fills, then the week, the course, the streak and the radar follow. The dial turns green when you reach your goal.",
        examples: [
          { name: "hours", label: "Today" },
          { name: "week", label: "Week and courses" },
          { name: "streak", label: "Streak and radar" },
        ],
      },
      {
        title: "Analytics draws itself",
        tab: "Analytics",
        text: "The numbers count up, the curves draw from left to right and the calendars fill week by week. Each graph waits until you scroll to it.",
        examples: one("analytics"),
        href: { label: "Open Analytics", to: "/analytics" },
      },
      {
        title: "The courses rise",
        tab: "Courses",
        text: "On the Courses page, the bars rise, the ring of activities closes and the small curves trace themselves.",
        examples: one("courses"),
        href: { label: "Open Courses", to: "/courses" },
      },
    ],
    also: [
      "In focus mode, the pieces of the plane fill smoothly. The bars of a week on the Airport page grow when you open it.",
      "On the Friends and Admin pages, the hours count up when they refresh.",
      "With \"reduce motion\" switched on in your system, everything shows at once.",
    ],
  },
  {
    version: "3.8",
    previous: "3.7",
    title: "Say what you are studying",
    features: [
      {
        title: "The boarding pass",
        tab: "Boarding pass",
        text: "The ticket at the end of Start session opens a boarding pass. Choose a course and an activity, or add new ones, then press Board. In a hurry? Start session still starts at once.",
        examples: one("pass"),
      },
      {
        title: "The summary is already filled in",
        tab: "Summary",
        text: "When you stop the timer, the course and activity from your boarding pass are already chosen. You only add your notes. Without a boarding pass, the summary opens as before.",
        examples: one("summary"),
      },
      {
        title: "The panel on the terminal roof",
        tab: "Roof panel",
        text: "In focus mode, a panel rises out of the roof with your course and activity. Click it to change them while you study.",
        examples: one("panel"),
      },
      {
        title: "Friends see what you study",
        tab: "Friends",
        text: "Your course and activity are on the roof when friends visit you, and on the Friends page. You can hide them in the settings.",
        examples: [
          { name: "visit", label: "On a visit" },
          { name: "friends", label: "On the map" },
        ],
        href: { label: "Open the settings", to: "/settings" },
      },
    ],
  },
  {
    version: "3.7",
    previous: "3.6",
    title: "Every version, before and now",
    features: [
      {
        title: "Examples of every version",
        text: "The Admin page had one example, the Monday departure. Now it shows every new feature of every version next to how it was before.",
        examples: one("gallery"),
      },
    ],
    also: ["The colour squares of the courses have their small size again. They had been too big since 2.5."],
  },
  {
    version: "3.6",
    previous: "3.5",
    title: "The ground crew learned to drive",
    features: [
      {
        title: "Real routes for the trucks and the stairs",
        text: "The vehicles went straight to their place, through the plane if it was in the way. Now they follow the service road, steer around the wings, reverse to the doors and wait for each other.",
        examples: [
          { name: "narrow", label: "Airliner" },
          { name: "jumbo", label: "Jumbo" },
          { name: "prop", label: "Turboprop" },
        ],
        live: "arrive",
        href: { label: "Open the dashboard", to: "/" },
      },
    ],
    also: ["The push-back tug, the plane-change film and the Monday departure use the same routes."],
  },
  {
    version: "3.5",
    previous: "3.4",
    title: "A real departure every Monday",
    features: [
      {
        title: "Monday departure with your recap",
        text: "The plane used to slide away while the camera turned to the next gate. Now you fly the departure yourself: push-back, taxi, line-up, take-off and cruise, and each step shows a stat of your week.",
        examples: one("monday"),
        live: "departure",
        href: { label: "Open the dashboard", to: "/" },
      },
    ],
    also: ["You can replay last week's departure with the button under the gate."],
  },
  {
    version: "3.4",
    previous: "3.3",
    title: "Your own island",
    features: [
      {
        title: "14 island shapes",
        text: "Every airport was the same rectangle. Now each account has its own island, with beaches, lagoons, forests, harbours or a volcano.",
        examples: one("airport"),
        href: { label: "Open your airport", to: "/airport" },
      },
      {
        title: "The island grows with your terminals",
        text: "When terminal 2 opens, the land gets bigger, the runway gets longer and a second runway is built.",
        examples: one("grow"),
        href: { label: "Open your airport", to: "/airport" },
      },
      {
        title: "A world map with real islands",
        text: "Your friends' islands have their own shapes too.",
        examples: one("map"),
        href: { label: "Open the world map", to: "/world" },
      },
      {
        title: "A follow-me car instead of the flag",
        text: "When a friend is studying, a yellow car stands next to their plane with the running timer on its roof.",
        examples: one("car"),
        href: { label: "Open the world map", to: "/world" },
      },
    ],
    also: ["The app moved to /studyTracker on the website."],
  },
  {
    version: "3.3",
    previous: "3.2",
    title: "See your friends' timers",
    features: [
      {
        title: "Timers on the world map",
        text: "The map only gave the minutes of a session. Now the timer of a friend runs second by second, and the others show their hours of today.",
        examples: one("map"),
        href: { label: "Open the world map", to: "/world" },
      },
      {
        title: "A small flag instead of the big banner",
        text: "The red banner hid the plane. It became a small flag, and the course and the timer moved to the name plate.",
        examples: one("flag"),
      },
      {
        title: "Is this username free?",
        text: "The sign-up form tells you while you type, and suggests another name.",
        examples: one("name"),
      },
    ],
  },
  {
    version: "3.2",
    previous: "3.1",
    title: "Meet at one gate",
    features: [
      {
        title: "Two friends who visit each other",
        text: "When two friends took off to each other, each one stood at the other's gate. Now the first to take off is the visitor and the other stays home, so both see the same gate and share one chat. The picture shows both screens.",
        examples: one("meet"),
        href: { label: "Open the world map", to: "/world" },
      },
    ],
    also: ["The dashboard tells you when a friend is on the way to your gate."],
  },
  {
    version: "3.1",
    previous: "3.0",
    title: "A real departure for every plane",
    features: [
      {
        title: "The film of a bigger plane",
        text: "The new plane used to replace the old one at once. Now the old one is pushed back and takes off, and the new one lands and parks.",
        examples: one("change"),
        live: "swap",
        href: { label: "Open the dashboard", to: "/" },
      },
    ],
  },
  {
    version: "3.0",
    previous: "2.7",
    title: "Your friends have airports too",
    features: [
      {
        title: "Fly to your friends",
        text: "A world map with an island for each friend. Your plane of the week taxis, takes off and parks at the gate next to theirs.",
        examples: one("visit"),
        missing: "There was only your own airport. No friends, no world map.",
        href: { label: "Open the world map", to: "/world" },
      },
      {
        title: "Chat from plane to plane",
        text: "Once you are parked, messages appear above both planes.",
        examples: one("chat"),
        missing: "There was no chat.",
        href: { label: "Open the world map", to: "/world" },
      },
      {
        title: "Accounts",
        text: "Everyone logs in to their own sessions, courses and airport.",
        examples: one("login"),
        missing: "There were no accounts: whoever opened the app saw the same airport.",
      },
      {
        title: "Your session is safe",
        text: "The timer goes on when the connection drops or when you are logged out, and the app tells you.",
        examples: [
          { name: "offline", label: "No connection" },
          { name: "safe", label: "Logged out" },
        ],
        missing: "The app said nothing when it lost the connection.",
      },
      {
        title: "The admin page",
        text: "Accounts, running sessions, who can sign up, an announcement and a backup.",
        examples: one("admin"),
        missing: "There was no admin page.",
      },
    ],
    also: ["Fourteen example friends to try it with."],
  },
  {
    version: "2.7",
    previous: "2.6",
    title: "Calendars you can read",
    features: [
      {
        title: "The Analytics calendars",
        text: "Bigger, with months, weekdays and a legend. Light squares are days up to your average, dark squares are days above it.",
        examples: one("calendars"),
        href: { label: "Open Analytics", to: "/analytics" },
      },
    ],
  },
  {
    version: "2.6",
    previous: "2.5",
    title: "Your blocus leaves its mark",
    features: [
      {
        title: "Blocus weeks stay military",
        text: "After a blocus the planes stayed grey, but their gates went back to normal. Now those weeks keep their camouflaged gate, sandbags and flag.",
        examples: one("stay"),
        href: { label: "Open your airport", to: "/airport" },
      },
      {
        title: "A softer shadow at take-off",
        text: "In focus mode, the shadow of a plane that takes off now moves away, gets lighter and stays on the ground of the airport.",
        examples: one("shadow"),
        href: { label: "Open focus mode", to: "/focus" },
      },
    ],
    also: ["The What's new window is shown only once."],
  },
  {
    version: "2.5",
    previous: "2.4",
    title: "War mode and a living gate",
    features: [
      {
        title: "The gate during a blocus",
        text: "The gate becomes a military stand, with crews in uniform, camouflage and a plane of that week's army branch.",
        examples: [
          { name: "gate", label: "Transport" },
          { name: "gate2", label: "Fighter", before: "gate" },
          { name: "gate3", label: "Giant airlifter", before: "gate" },
        ],
        href: { label: "Set up a blocus", to: "/settings?tab=Airport" },
      },
      {
        title: "The airport during a blocus",
        text: "The whole island gets its war colours.",
        examples: one("airport"),
        href: { label: "Open your airport", to: "/airport" },
      },
      {
        title: "The hangar during a blocus",
        text: "Focus mode builds a military plane, in a military hangar.",
        examples: one("focus"),
        href: { label: "Open focus mode", to: "/focus" },
      },
      {
        title: "25 military planes",
        text: "Five for each level, next to the airliners you already had.",
        examples: one("fleet"),
        href: { label: "See them in the hangar", to: "/settings?tab=Hangar" },
      },
      {
        title: "Blocus periods in the settings",
        text: "Dates, country, colours and army branches.",
        examples: one("settings"),
        href: { label: "Open the settings", to: "/settings?tab=Airport" },
      },
      {
        title: "A new week moves the gate",
        text: "On Monday the stand was simply empty. In 2.5 the old plane leaves, the camera turns to the new gate and the trucks park there. Version 3.5 replaced this with the full departure.",
        examples: one("week"),
      },
      {
        title: "The plane arrives after the first session",
        text: "The plane used to appear at once. Now it taxis in, and the trucks drive to it.",
        examples: one("arrive"),
        live: "arrive",
      },
      {
        title: "The What's new window",
        text: "A short tour after each update.",
        examples: one("news"),
        missing: "Nothing told you what had changed.",
      },
    ],
  },
  {
    version: "2.4",
    previous: "2.3",
    title: "Stairs, propellers and the full hangar",
    features: [
      {
        title: "Stairs in front of the plane",
        text: "On planes with a low tail the stairs were half hidden. Now you see them up to the door.",
        examples: one("stairs"),
      },
      {
        title: "Propellers in the right place",
        text: "The propeller is drawn on the nose of the engine, and no longer behind it.",
        examples: one("props"),
      },
      {
        title: "All the planes in Settings",
        text: "A new Hangar tab lists every model of every level.",
        examples: one("hangar"),
        href: { label: "Open the hangar", to: "/settings?tab=Hangar" },
      },
    ],
  },
  {
    version: "2.3",
    previous: "2.2",
    title: "Redrawn planes",
    features: [
      {
        title: "Rounder planes",
        text: "Every model was drawn again, with a round body, a pointed nose and swept wings and tails.",
        examples: one("planes"),
        href: { label: "Open the hangar", to: "/settings?tab=Hangar" },
      },
      {
        title: "Equipment that fits the plane",
        text: "Stairs and trucks go to the real doors. No more stairs against the tail.",
        examples: one("fit"),
      },
    ],
    also: ["This week's plane is BOARDING on the departures board and on the gate sign."],
  },
  {
    version: "2.2",
    previous: "2.1",
    title: "Signs you can read",
    features: [
      {
        title: "Sharp signs on the terminal",
        text: "The text follows the curve of the building, and you can read it.",
        examples: one("signs"),
      },
      {
        title: "The menu pushes the page",
        text: "The open menu used to cover the page. Now the page moves over.",
        examples: one("menu"),
      },
      {
        title: "Hours per day in the build log",
        text: "The bars added up all week. Now each bar is one day, with its hours.",
        examples: one("log"),
        href: { label: "Open your airport", to: "/airport" },
      },
      {
        title: "The hangar shows your planes",
        text: "Only the planes you own, no more grey ones.",
        examples: one("hangar"),
        href: { label: "Open your airport", to: "/airport" },
      },
    ],
    also: ["You no longer get the same plane twice in a row while others are left."],
  },
  {
    version: "2.1",
    previous: "2.0",
    title: "A living gate on the dashboard",
    features: [
      {
        title: "Your plane at its gate",
        text: "The dashboard showed a building site with the next plane. Now it shows the plane you have reached, with passengers, trucks and jet bridges that grow with it.",
        examples: one("gate"),
        href: { label: "Open the dashboard", to: "/" },
      },
      {
        title: "Heat colours in the calendar",
        text: "The more you studied that day, the darker the orange.",
        examples: one("heat"),
        href: { label: "Open the dashboard", to: "/" },
      },
      {
        title: "Double deckers",
        text: "The biggest class was only 747s. It got two A380-style planes.",
        examples: one("a380"),
        href: { label: "Open the hangar", to: "/settings?tab=Hangar" },
      },
    ],
  },
  {
    version: "2.0",
    previous: "1.0",
    title: "A new look",
    features: [
      {
        title: "Fly into focus mode",
        text: "Start session used to only start the timer. Now you fly into the hangar, and back out when you leave.",
        examples: one("start"),
      },
      {
        title: "The hangar in focus mode",
        text: "The focus page was a big clock above the building site. Now you see your plane being built, one piece at a time.",
        examples: one("focus"),
        href: { label: "Open focus mode", to: "/focus" },
      },
      {
        title: "An airport that starts small",
        text: "It shows only your weeks since you started, with bigger planes, airlines, and a map you can zoom and drag.",
        examples: one("airport"),
        href: { label: "Open your airport", to: "/airport" },
      },
      {
        title: "Icon menu",
        text: "The menu is a bar of icons that opens when you point at it, and the gate got more room.",
        examples: one("menu"),
      },
    ],
  },
  {
    version: "1.0",
    title: "Where it started",
    features: [
      { title: "The first dashboard", text: "Your day, your week, and a plane in scaffolding.", examples: one("dashboard") },
      { title: "The first airport", text: "The whole school year, with building sites for the months to come.", examples: one("airport") },
      { title: "The first focus mode", text: "A big clock above the building site.", examples: one("focus") },
    ],
  },
];
