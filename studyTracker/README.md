# Airport · study tracker

Track your study hours. Every week (Monday 00:00 to Sunday 23:59) builds one plane at its gate on a pixel-art airport island. The more you study, the bigger the plane. A week with no study leaves a surprise at its gate.

Everyone has their own account and airport, and can fly to their friends' airports. Runs with Next.js and one SQLite file, on your computer or on a server.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm run dev        # then open http://localhost:3000/studyTracker
```

For a faster, production-like run:

```bash
npm run build
npm start
```

The first launch asks you to create an account. **The first account is the admin**, and it takes over the sessions you saved before version 3. Your island starts with foundations only, and the airport "opens" on the Monday of the week you first launch it (earlier weeks are never turned into wrecks).

## Where your data lives

- Database: `data/airport.db` (created automatically).
- To use another file, set `AIRPORT_DB`, e.g. `AIRPORT_DB=./data/other.db npm run dev`.
- Back up from **Settings → Data** (CSV export or full JSON backup, which you can restore).

- Voice messages of today: `data/voice/` (they are not in the backups).
- The keys of the alerts: `data/push-keys.json`, made at the first use. Keep it: with other keys, everybody has to allow alerts again.

### Updating the code without losing your data

Your data is only in the `data/` folder. The code zips never contain a `data/` folder, so a new version can't overwrite it.

1. Optional safety net: **Settings → Data → Full backup (JSON)**.
2. Stop the app (Ctrl+C in the terminal).
3. Unzip the new version into a new folder, then copy your old `data/` folder into it.
   (Unzipping straight over the old folder also works.)
4. Run `npm install`, then `npm run dev` as usual.

**Coming from version 2:** the first start copies your database to `data/airport-before-v3.db`, then adds the
accounts. Create your account in the app: it receives all your sessions, courses and settings.

When a new version needs a change to the database, it updates the tables itself on start, keeping your sessions.

### Preview with demo data

This fills a **separate** demo database and never touches `data/airport.db`:

```bash
AIRPORT_DB=./data/demo.db npm run seed:demo
AIRPORT_DB=./data/demo.db npm run dev
```

Then create any account in the app: it receives the demo sessions.

Add `DEMO_WEEKS=2` to the seed command to get only last week and this week, like a fresh start.

## Accounts and logins

Each account has its own sessions, courses, settings and airport. The times are in `config/accounts.ts`:

| | Default |
|---|---|
| Logged out after this long without opening the app | 30 days |
| Same, with "Keep me logged in" not ticked | 24 hours, or when the browser closes |
| Password asked again whatever happens | 180 days |
| Extra time when a login would end during a session | 24 hours |

An open page renews the login, so you are not logged out in the middle of a session.

**A running session lives in the database, not in the page.** It goes on when the connection drops, the page
closes, the computer restarts or you log out. Start, pause and stop also work without connection: they are kept in the
browser with their real time and sent when the connection is back. If the app was closed for more than 10 minutes
during a session, it asks whether you were still studying, so forgotten timers don't add hours.

**Forgot a password?** (`lib/resets.ts`) **Forgot your password?** on the login page asks for a username and an email address:

1. The admin gets a mail in the mailbox of the Support page. Its button opens **Admin → Messages**.
2. The page compares the request with what the app knows: the device, the address, earlier requests and wrong passwords.
   That is only a help. Anyone can type a username, so ask the person yourself, by phone or in a chat you already have.
3. **Approve** mails the code to the address in the request, and shows it once so that you can also send it yourself. It works
   once, for 24 hours (`RESET_CODE_MS` in `config/accounts.ts`), and stops after 10 wrong tries. The old password works until then.

A request without an answer ends after 3 days. Whoever asks never learns if the account exists. The links in these mails use
the address of the site from the last time an admin opened the Admin page, so open it once after you put the site online.
**Reset password** in the list of accounts still makes a temporary password by hand.

If you are the admin and forgot your own, run this in the app folder:

```bash
npm run reset-password -- your-username
```

## Friends and the world map

**Friends** in the menu opens the world map. Add someone by username; once they accept, their island appears. Click
it and your plane of the week follows the yellow lines to the runway, takes off, lands there and parks at a free stand near your friend's plane. Messages show above both planes
and whoever has a session running gets a yellow follow-me car next to their plane, with the live timer on its board. On the map, each island shows the running timer, or the hours of today. The friend sees your plane next to theirs on their
dashboard. Friends see your airport, planes and hours, never your notes. While you study, they also see the course and the activity you
chose: on the roof panel above your gate, on the map and in the friends list. The car, and the course with the activity,
can be hidden in **Settings → Account**.

**Two friends who visit each other at the same time** meet at one gate. The first to take off is the visitor. The other one
stays home as the host: "Visit" becomes "Meet" for a friend who is at your gate or on the way, and if both press the button at the same
moment, the server lets only one plane leave and sends the other person to their own dashboard. When the visitor flies home, either
of them can visit again. The rule is `goTo` in `lib/social.ts`.

**When a friend starts studying**, a boarding pass slides in on every page, and the bell next to **Start session** keeps
the ones you missed. Switch it off in **Settings → Account**.

### The friends' zone

When you start a session and you have friends, the app asks where you want to study: in the hangar, or in the friends'
zone. The zone is an island with one gate per person (at least 4, at most 12). It brings together everybody who is
there and connected through friends: if A knows D, B knows A and C knows D, the four of them share one airport. Visit a
friend who is in a group and you can join the group instead.

After sunset the round terminal makes way for a campfire. The hour is that of the real sunset where each person is, worked
out from the time zone of their browser (`lib/sun.ts`, `config/time-zones.ts`); the app never asks for a location.
The middle of the zone grows with the people: one building for the first one and a pavilion for each other person, or one
coloured flame each (`lib/zone-center.ts`). A part grows when its plane touches the runway and goes when it takes off.

Only one plane moves at a time, so planes never meet (`lib/zone-traffic.ts`). When several people arrive together, the
server clears one to land (`askToLand` in `lib/friends-zone.ts`) and the others circle over the zone until it is their turn.

**Dashboard** (or Esc) at the zone shows the other pages again. Your plane stays at its gate while the app is open or your
session runs, and the button with the four corners at the top right of each page takes you back.

Everybody at the zone, or on the way to it, hears the **tower radio** (`lib/zone-chat.ts`). Like a real voice, a message only
reaches the people who are there at that moment. What you heard stays on your radio until midnight, also when you leave and
come back; then they are erased and the **logbook** of that place keeps a recap. Each gate has its own colour (`lib/people-colors.ts`), used on the radio,
over the plane, on the rug and in the fire.

The lounge has its own radio, for text and voice. The server marks what is said there and only gives it to the people who
were in the lounge at that moment. People in the lounge do not get the messages of the gates either. These messages stay until
midnight too. They are not in the logbook: the lounge radio itself shows a recap of the last day you were there, for a week
(table `lounge_recaps`).

**Logbook** (`components/Logbook.tsx`, `lib/diary.ts`): the small book next to the radio. One page for each day that has passed,
with the hours, the winners (most studied, longest session, most messages), a crown for the best student and a recap of the
radio. The friends' zone has one, about you and your friends. Each private island with a name has its own, for its people only:
it counts the sessions studied there (`sessions.island`; a session counts whole for the last such island where it ran). The
hours are read from the sessions, so a corrected session is right there too. The recap is written at midnight (server time)
for each person, from the messages they
could hear, visits included, and kept in the table `diary`. `lib/radio-recap.ts` makes it: a small program that counts words
with the lists of `config/radio-words.ts` (English, French, Dutch, Italian). No AI model and no other service is used. Voice
messages are only counted. The chat between two gates during a visit stays 30 days, as before.

**Voice messages** are off until a user switches them on in **Settings → Session**; sending and hearing are two choices. The
browser records (20 seconds at most), makes it sound like a radio (`lib/radio-voice.ts`) and sends it to this server only.
`lib/voice.ts` keeps it in `data/voice/` and gives it only to the people who were at the zone when it was sent. At
midnight it can't be played any more, and the server erases it within a minute (or at its next start). At the gates of the
friends' zone a message never plays by itself: it waits in the radio. On a private island and in the lounge it plays when it
arrives, or a silent question comes first (the choice in Settings). The lengths, volumes and the start sound are in `config/voice.ts` and
`public/sounds/`. Browsers only give the microphone to a page on HTTPS or on `localhost`.

**The lounge** (`lib/lounge.ts`, `lib/lounge-scene.ts`, times in `config/lounge.ts`): after **Stop & save** on an island, the app asks
where to go, the lounge or home. Without an answer the plane flies home after 2 minutes, also when the page is closed (`sendHome` in
`lib/friends-zone.ts`). A paused session keeps its gate. In the lounge you choose the length of your break, and the departure board shows everybody's
countdown. Your plane waits at its gate, with the page open or closed, and a round badge with a cup and the time left stands over it. At the end there is a sound and a question on every page.
Whoever does not answer within 5 minutes flies home.

The buttons at the right zoom on the island (`components/ZoneCanvas.tsx`); pinch, Ctrl or ⌘ + wheel, and drag work too.

**Fly to friends** in the hangar and **Fly to hangar** at the zone change place during a session. The timer keeps running.

**Invitations** (`lib/zone-invites.ts`): **+ Invite friends** at the zone sends a boarding pass to a friend, on every page they open.
For somebody without an account, **Share…** in the same window (and **Invite with a link** on the Friends page) opens a
postcard (`components/Postcard.tsx`) with your words, the link and the invite code of the Admin page. Everybody with an account
can share that code; change it on the Admin page and the old one stops working. When nobody can create an account, the
postcard is hidden. The share menu needs https.

The link of a postcard shows the card as its picture in Messenger, WhatsApp and other apps. The browser of the sender draws it
(`lib/postcard-art.ts`) and the server keeps it in `data/postcards/` (`lib/postcards.ts`), under a random name. These apps fetch it
without a login, so whoever has the link can see the picture. The last 40 cards of each user are kept, for 180 days at most; after that
the link still works, with the general picture `public/postcard.jpg`. For this the site must be reachable from the internet, on https.

**Private islands** (`lib/private-islands.ts`, `components/PrivateFlight.tsx`): the third card of **Start session** makes a zone
for the friends you give a seat, at most 12 planes. Only they see it on the map, from the invitation on; "Not now", or no
answer within 15 minutes, takes it away again. Everybody on it can invite their own friends. It has its own radio, voice messages
and lounge, and it is erased when the last person leaves. The others see that you study, but not where.

With **Keep this island** it gets a name and stays, also when it is empty. Only its owner invites people (12 at most, the owner
included), and once is enough: they then find it on the map and in **Start session**. "Not now" only closes the pass on the
screen. The owner can rename it, remove people or delete it, and the others can leave it (`components/IslandPeople.tsx`,
`/api/island`). When the owner's account is deleted, the person who came first takes over.

Invited while on a private island, you choose: leave, or invite that friend to your island. When you leave, you meet on the
friends' zone, on their private island, or on a new one. If your friend has to move too, they are asked first, and both planes
take off when they accept (`lib/meetings.ts`).

Who is there and at which gate is decided
in `lib/friends-zone.ts`. On the Admin page you can send three example friends to the zone to try it alone.

The first account starts with 14 invented friends, written in `config/demo-friends.ts`. They study at their own times
(from their profile, no server job needed) and send short automatic answers. On the Admin page you can hide them for
everybody and show them again: nothing is erased.

## Admin page

Only for admins: accounts in use, study hours per day, running sessions, accounts (temporary password, log out
everywhere, stop a forgotten timer, make admin, switch off, delete), who can create an account (anyone, invite code,
nobody), an announcement for everybody's dashboard, the example friends, a copy of the database and an activity log.
The page never shows notes or messages, but the downloaded database contains everything, so keep it private.

The **Versions** tab shows every new feature of every version, before and now, side by side. The examples are
recordings of the real old versions, all with the same invented data. **Try it live** plays the Monday departure, the
arrival and the plane-change film on the current code, with junk data, and saves nothing.

To add a version, put its pictures (`.webp`) and films (`.mp4`) in `public/versions/<version>/`, their sizes in
`config/version-media.json`, and its texts in `config/version-gallery.ts`. Files in `public/` can be opened by anyone who
knows their address, so never record real data there.

## Support page: the mailbox

The **Support** page sends questions, problems and ideas by email, and keeps a copy on the Admin page. Give it a mailbox:

1. Copy `mail.env.example` to `data/mail.env` (next to the database).
2. Fill in the server, the address and the password of the mailbox. For OVH the example is already filled in, except the
   address and the password.
3. Save. No restart is needed. The Admin page tells what is still missing and can send a test.

The password belongs only in that file: git ignores it, and an update of the app does not touch it. `SUPPORT_PHONE` in the
same file shows a phone number on the page.

## Put it online

The app is served under `/studyTracker`. To change that, see `config/base-path.ts`.

- **Create your own account before the site is public**, because the first account becomes the admin. Then choose
  who can join on the Admin page (an invite code is a good start).
- Use a host with a disk that stays (a small server or a container with a volume). Hosts that erase files at each
  deploy would erase `data/`.
- Run `npm run build` and `npm start` behind HTTPS. The proxy (Caddy, nginx…) must pass `Host`, `X-Forwarded-Proto` and set
  `X-Forwarded-For` itself, so that wrong-password limits work per visitor.
- Set the time zone of the server, e.g. `TZ=Europe/Brussels`: weeks and days follow the server's clock.
- Run one copy of the app only, and download the database from the Admin page now and then.

## How the airport works

- One island per school year, with 3 terminals: T1 Sep–Jan, T2 Feb–Jun, T3 Jul–Aug. Dates are editable per year in **Settings → Airport**.
- Each month is a round satellite around its terminal (lettered A, B, C… through the year).
- Each week is one gate on the satellite of its Monday's month, with one plane.
- The current week's gate shows the plane you have reached so far, finished and painted. It takes off on Sunday at 23:59, or earlier if you use **End week early**.
- The Airport page only shows what you have built: the weeks since your first session, up to this week. Other terminals and future satellites stay hidden until their first week arrives. The view fits the island automatically.
- Every account has its own island: one of the 14 shapes of `config/islands.ts`, drawn at random when the account is created (the shapes the fewest people have come first), and kept for good. The land has room for all the terminals that are open. It only gets bigger when a new terminal opens; from the second terminal on there is a second runway.
- One yellow line leaves the runway, goes around every terminal (one way, see the white arrows) and comes back to the runway. It splits only in front of each gate. The second terminal stands next to the first one and the third closes a triangle. `lib/taxiways.ts` works all of it out from the real size of the planes: the satellites move out until every plane reaches its gate without touching another one.
- Planes leave the ground well before the end of the runway and touch down after its start (`climbAt` in `lib/flight.ts`).
  In the air the plane tilts, folds its wheels and flies between clouds (`lib/flight-film.ts`).
- Zoom with the + / − buttons (or Ctrl/⌘ + scroll, or a pinch), drag to move around, and press the frame button to fit everything again.

## Dashboard: your gate

The big scene in the middle of the dashboard shows what you have **achieved** this week: the plane of the class you reached, parked nose-in at a curved gate of the satellite (the same round building you see on the Airport page), with the gate name, a docking display showing the plane type and a departure screen. The next plane is built in the hangar (focus mode); the bar under the scene shows its progress.

The gate is laid out like a real one: passengers board through the left doors (bridges or stairs), catering, baggage, fuel and toilet service work from the right side, the tug waits at the nose for push-back, the red line marks where vehicles may park, and a service road runs along the terminal under the bridges. The equipment grows with the plane:

| Class | Hours | Seats | At the gate |
|---|---|---|---|
| Bush plane | 0h+ | 3 | Walk-out stand, hand ladder, baggage trolley, fuel cart |
| Turboprop | 5h+ | 70 | Painted walkway, rear airstairs, baggage cart, ground power, fuel truck |
| Regional jet | 15h+ | 90 | Two stair trucks, belt loader, baggage train, push-back tug |
| Airliner | 25h+ | 180 | 1 jet bridge, 2 belt loaders, baggage trains, catering, fuel truck, toilet service |
| Jumbo jet: 747 | 35h+ | 410 | 2 jet bridges, container loaders and dollies, 2 catering trucks, hydrant fuel, conditioned air |
| Jumbo jet: A380 | 35h+ | 550 | 3 jet bridges (one to the upper deck), upper-deck catering, 2 hydrant dispensers |

The jumbo class picks its model per week among the 747 family and the A380 double-decker.

The equipment list is `GATE_KIT` in `lib/gate.ts`. Stairs, bridges and trucks are
placed from the plane's real door and cargo positions (`planeDoors` in `lib/plane.ts`,
scaled from the airport planning manuals), and each one is checked against the
plane's shape so nothing ever sits on a wing, an engine or the tailplane. When a
truck stands in front of the plane but under a tailplane or wing, it is drawn in
front and only that plane part is put back over it. While
the week runs, the gate screen and the Departures board show BOARDING.

The vehicles find their own way between the plane and the parking slots along the edge of the stand
(`lib/ground-traffic.ts`). They drive cab first with a real turning circle, back up for the last metres, and keep clear
of the plane, the jet bridges and each other. Baggage trains come and go by the service road. The routes are worked out
once per plane model, just before a film starts.

### A new week at the gate

On the first visit of a new week, last week's plane departs in full screen. The departure has steps, and each one
shows a number of the week: hours (gate), sessions (push-back), best day (taxi), longest session (line-up), main course
(take-off) and the logbook with the rank of the week (cruise). The plane waits at the end of each step until you press
the button. Pressed while the plane still moves, the button hurries it to the next step. Then the camera turns to the
new gate, where the ground services park. **Skip** or Esc closes it, and **Replay last week's departure** under the
gate shows it again. It plays once per account, on whichever device you open first, and not while a session is running.
A week without study has no plane, so it has no departure.

The stand stays empty until the first session of the week is saved. Then the new plane taxis in and the stairs, fuel
truck and loaders drive from the waiting area to it. With "reduce motion" switched on in your system, the departure
shows still pictures, and the other films are skipped.

Try it with invented data on the Admin page: **Versions**, 3.5, **Try it live**. The texts are in
`components/WeekDeparture.tsx`, the numbers in `lib/recap.ts`, the film in `lib/departure.ts`.

### A bigger plane is finished

While a session runs, the gate keeps the plane of your saved hours. Only the hangar (focus mode) and the bar under the
gate follow the running session. When you save the session and it finished a bigger plane, the dashboard plays a film
of about 45 seconds (Skip button in the corner): the trucks and jet bridges leave, the camera moves back to show the
runway, a tug pushes the old plane back and drives away, the plane taxis and takes off, the new one lands and taxis to
the gate, the camera comes back and the trucks drive to it. If you save the session from another page, the film waits for your next visit to the
dashboard. The steps and their durations are in `planSwap` in `lib/gate-swap.ts`.

## Blocus periods: war mode

Settings → Airport → **Blocus periods** lets you add up to six periods (for example
the three blocuses of the year). For each one you give the dates, a country, its three
flag colours (they make the roundel) and the army branches, one per line. Every week
that touches a blocus flies for the next branch in the list, in turn.

During a blocus the airport becomes an air base:

- Planes are military, still picked by level: trainers and spotters at level 1,
  tactical transports with rear ramps at level 2, jet fighters at level 3, early
  warning, tankers and bombers at level 4, strategic airlifters at level 5. They wear
  the branch's paint (grey for the air force, blue-grey for the navy, olive camouflage
  for the army, dark for special forces) with your country's roundels and fin flash.
- The island, the gate and the hangar get a drab war skin: sandbags, a radar, the
  flag on the roof, "STAND", "SORTIE" and "SCRAMBLE" on the signs, crews in uniform.
- The ground kit changes: crew ladders and stairs, ramps with forklifts and pallets,
  munitions trailers for the fighters. No jet bridges.
- The Departures board shows the branch and SCRAMBLE / ON MISSION.

When the blocus is over the airport goes back to peace, but the planes and gates of
those weeks stay military, also the weeks that were only partly in the blocus. On the
Airport page they keep a drab stand with sandbags and a flag, and their side of the
satellite stays camouflaged. A period you add for past dates changes those weeks too.
Removing a period that has already started keeps its weeks military; it moves to a
small list under the periods, where "Back to civilian planes" undoes it.

The military models are `WAR_MODELS` in `config/plane-models.ts`; branch colours are
in `lib/war.ts`. Settings → Hangar shows them under "War mode hangar".

## Holiday periods

Settings → Airport → **Holiday periods** takes a name and two dates. A holiday week is a normal week: same gate, and the
hours count. Only a holiday week without any study is different. Instead of an empty gate or a wreck, a plane made for the
holidays stands there: the gift express from October to March, the lagoon seaplane from April to September. As soon as a
session of that week is saved, your own plane takes its place. Holiday planes do not count as planes that departed.

The planes are `HOLIDAY_MODELS` in `config/plane-models.ts`, their stands are drawn in `lib/holiday-scene.ts`, and the
rules are in `lib/holiday.ts`.

## Analytics calendars

The three year calendars show one square per day, with weeks as columns. **Study hours** and
**Sessions per day** are coloured from your own average per study day (days without study
don't count): light shades are days up to your average, dark shades are days with more than
your average. The scale moves with your average as you save sessions. **Main course of each
day** uses the course colours. The shades and steps are in `lib/heat.ts`.

## Numbers and graphs that move

Everything that shows hours glides to its new value. After you save a session, the dashboard updates one part after the
other: the hours of today, the new session, the week, the course, the streak and the radar. Opening a page draws its
graphs once, when they come on the screen. The timings are in `components/Motion.tsx` and at the end of `app/v3.css`.
With "reduce motion" switched on in your system, everything shows at once.

## The tour of the first visit

A new account opens on a short tour of the app: six stops on the dashboard, with Back, Next and Skip (or Esc). It
comes once per account: closing it is saved with the account's settings (`tourSeen`), so it does not come back on another
device. Accounts that already have sessions never get it by themselves. **Settings → Profile → Show the tour** plays it again.
The texts and the stops are in `config/tour.ts`.

## What's new

After an update, the app shows once what the new version brings. Once closed, it does not come back until the next version. The panel has one tab
for each new thing, with the same texts and Before / Now examples as the Versions tab of the Admin page. So write a new
version once, in `config/version-gallery.ts`, and name it in `config/whats-new.ts`. A version that is not named there
shows nothing.

## Focus mode: the hangar

- Pressing **Start session** flies you into the construction site (zoom + clouds). **Stop & save** flies you back to the dashboard, then asks for the course and notes. Esc or the Dashboard button goes back without stopping the timer.
- The ticket at the end of **Start session** opens a boarding pass, where you can choose a course and an activity first, or add new ones. **Board** starts the session. It is optional: the summary at the end is filled in with what you chose, and stays as usual when you chose nothing.
- The course and activity come out of the terminal roof on a panel. Click the panel to change them while you study. Without a course, point at the roof to add one.
- While you study, the hangar assembles the **next** plane class. The hours to that class are cut into pieces of about one hour (0 → 5h to the Turboprop = 5 pieces, 5 → 15h to the Regional jet = 10 pieces). Each piece adds parts: landing gear, nose, centre and rear fuselage, wings, tail, engines, cockpit and windows, then paint.
- The crane lowers the next piece as you get through the hour. The build sheet on the right lists every step and the time to the next piece.
- The plane you already earned this week waits outside at the terminal stand. Passengers walk behind the glass, ground vehicles drive around and a plane takes off now and then.
- The sky follows your local time (dawn, day, dusk, night). Everything pauses with the Pause button.

## Alerts

A user allows alerts for each device in **Settings → Session**, or when choosing a break. The server then sends one when the break in
the lounge ends or a friend invites them to the friends' zone, also when the app is closed (`lib/push.ts`, `public/sw.js`). It goes through the push service of the browser's
maker (Apple, Google, Mozilla or Microsoft), encrypted for that browser, so the server must be able to reach the internet.

- Alerts need HTTPS (or `localhost`, but Apple refuses `localhost`).
- On an iPhone or iPad they only work from the Home Screen, with iOS or iPadOS 16.4 or newer. Settings shows the steps.
- In Safari on a Mac, alerts always have the Safari logo. Added to the Dock (macOS Sonoma or newer), the app shows its own. Settings shows the steps.
- They stop when the user logs out on that device.

## Airport journey

Off until it is switched on in **Settings → Session**. The user chooses a departure airport on the map and how often to reach
another one (every 10 minutes to every hour). The buttons on the map zoom in until the airports show their codes; drag, pinch and Ctrl or ⌘ + wheel work too. `lib/journey.ts` picks an airport whose flight takes about the time studied: 40
minutes plus the distance at 780 km/h. The letters show next to the timer, in the widget, and to friends who may see
the timer. Each session goes to other places.

`config/airports.json` and `public/geo/world.json` are made by `scripts/build-airports.mjs` from OurAirports and Natural Earth,
which are both in the public domain. Only large airports with regular flights are in the list.

## Timer widget

Off until it is switched on in **Settings → Session** (`components/TimerWidget.tsx`, drawn by `lib/runway-widget.ts`). A web page
can stay on top of other apps in two ways, and the app takes the one the browser has:

- Chrome, Edge and Firefox on a computer: a small window. It opens with the session. The browser adds its own title bar.
- Safari, and Chrome on Android: a floating video, opened with **Show widget**. Apple refuses it in
  an app opened from the Home Screen. There, **Show widget** opens `/widget` in Safari (iOS or iPadOS 17 or newer), where one tap starts it. The
  link has a key that only shows the time on the timer (`lib/widget-key.ts`) and ends with the login.

In the small window, the land, the runways and the plane are layers that the browser moves by itself (`lib/widget-layers.ts`), so
it stays smooth when the page is busy. The floating video is drawn 30 times a second.

The page must stay open behind it. Firefox on Android has neither, and says so in Settings.

## Airlines and registrations

Every plane gets an operator and a Belgian-style registration (OO-XXX), picked from its week so it never changes. Small piston planes fly for a club, freighters for a cargo company, the rest for an airline. The names are made up. Edit or add them in `config/airlines.ts`.

Users can paint their planes: the button at the gate, a click on the plane, or **Settings → Hangar**. `components/PaintShop.tsx`
is the editor, `lib/paint.ts` what a paint is and its checks, `lib/skin.ts` draws it on the plane. The 20 real airlines are in
`config/world-airlines.ts`, the stickers in `config/stickers.ts`. A paint counts from the week it was chosen in; army and
holiday planes keep their own.

## Editing the plane steps

Open `config/planes.ts`. Each class has a name, the minimum weekly hours, and a drawing size (1–5):

```ts
export const PLANE_CLASSES: PlaneClass[] = [
  { id: "bush", name: "Bush plane", minHours: 0, size: 1 },
  { id: "turboprop", name: "Turboprop", minHours: 5, size: 2 },
  ...
];
```

You can also override the thresholds without touching code in **Settings → Airport**.
Other defaults (terminal dates, goals) are in `config/airport.ts`.

## Project map

```
app/(app)/           pages (Dashboard, Focus, Sessions, Airport, Friends, Analytics, Courses, Settings, Admin)
app/(auth)/          log in and create an account
app/api/             JSON routes used by the pages; each one checks the login (lib/api.ts)
components/          shared UI (menu, timer, end-session dialog, world map, shared gate, chat, charts)
config/              plane classes and models, airlines, airport defaults, accounts, example friends  ← edit these
lib/db.ts            SQLite connection, tables and updates from older versions
lib/auth.ts          passwords and logins
lib/data.ts          sessions, timer, courses, settings of one user
lib/social.ts        friends, visits and chat
lib/demo.ts          the example friends' life
lib/admin.ts         numbers for the Admin page
lib/airport.ts       turns sessions into terminals → satellites → gates → planes
lib/stats.ts         numbers for the dashboard, analytics and courses pages
lib/iso.ts           the isometric pixel-art renderer: island, thumbnails, text
lib/plane.ts         the plane models: round fuselage, wings, engines, tail, gear,
                     real door / cargo positions (planeDoors) and shape test (planeHit)
lib/gate.ts          the gate scene, for one plane or two (terminal, bridges, vehicles)
lib/ground-traffic.ts  the routes of the ground vehicles around a plane
lib/gate-swap.ts     the film when a bigger plane takes the gate
lib/departure.ts     the departure that opens a new week
lib/recap.ts         the numbers of a finished week (recap-demo.ts: invented ones for the Admin page)
lib/island.ts        the land: coast, beaches, runways (config/islands.ts holds the shapes)
lib/taxiways.ts      where terminals and gates stand, the yellow lines, and the room between planes
lib/island-draw.ts   draws the land and its sights (volcano, villages, boats, trees)
lib/studying.ts      the follow-me car of whoever is studying
lib/flight.ts        the path and speed of the flight between two islands
lib/flight-film.ts   the look of the flight: the tilted plane, its shadow and the clouds
lib/friends-zone.ts  who shares the friends' zone, at which gate, and who lands first
lib/private-islands.ts  private islands: who may see them
lib/zone-chat.ts     the tower radio of the zone (people-colors.ts: one colour per person)
lib/voice.ts         voice messages: who may hear them, and erasing them (radio-voice.ts: the radio sound, in the browser; public/voice-recorder.js: reads the microphone)
lib/resets.ts        forgotten passwords: the request, the checks and the code
lib/postcards.ts     the picture of an invitation link (postcard-art.ts: draws it, in the browser)
lib/lounge.ts        breaks in the lounge (lounge-scene.ts: its picture)
lib/push.ts          alerts with the app closed (alerts.ts: the browser side)
lib/widget-key.ts    the timer page in Safari for the app of the Home Screen
lib/journey.ts       the airports reached while studying
lib/runway-widget.ts the picture of the timer widget (widget-layers.ts: how it moves in the small window)
lib/zone-center.ts   the pavilions and the campfire, which grow with the people
lib/zone.ts          the island of the zone (zone-scene.ts: its pictures, zone-traffic.ts: one plane at a time)
lib/sun.ts           sunset and sunrise where the user is
lib/holiday.ts       holiday periods (holiday-scene.ts: the snow and the lagoon)
lib/mail.ts          sends the mail of the Support page and of forgotten passwords
lib/hangar.ts        the animated hangar scene of focus mode
lib/roof-panel.ts    the panel with the course and activity on the terminal roof
lib/job.ts           the course and activity of a running session
lib/build.ts         turns this week's hours into build pieces
public/versions/     the before and now examples of the Admin page (config/version-gallery.ts)
scripts/             demo data for previews, password reset
```


## Hangar in Settings

Settings → Hangar lists every plane model of every class (the Airport page shows only the ones you own).
