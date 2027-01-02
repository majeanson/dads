# dads — working notes

Read [PLAN.md](PLAN.md) first. It holds the locked decisions and the milestone
list; do not relitigate a decision recorded there without asking.

This file is the rules. **Why each one exists — what broke, what was tried,
when it changed — is in [docs/decisions.md](docs/decisions.md), under the same
heading.** Look there before changing a rule that seems arbitrary; most of
them were learned the hard way. New reasoning goes there, the rule goes here.

## Rules

- **This repo only.** `~/Documents/WebApp` is a separate parent repo. Never
  commit or push anything outside `dads/`.
- **DO for live, D1 for durable.** Presence, chat fan-out, typing and relayed
  table events live in `RoomDO`. Anything that must survive an eviction —
  check-ins, commitments, prompts, message archive — goes to D1. Long-lived
  records in DO storage are on the wrong side.
- **Multi-group from day one.** Every query is keyed by `group_id`.
- **Tests run against the real schema.** `vitest.config.ts` applies
  `migrations/` to the faked D1; a migration that does not apply fails.
- **Playwright matches accessible names by substring.** Scope to a landmark
  and pass `exact: true` for short names. Same for `getByLabel`.
- **A control needs a real bounding box.** A visually-hidden radio at
  `width:0;height:0` has no hit area; fill the label with
  `position:absolute;inset:0;opacity:0` instead.
- **A fresh browser context is a fresh dad** (cookie + localStorage). Give
  each e2e test its own names.
- **Behavioural e2e only.** Assert what a dad can do, not what a pixel looks
  like.
- **Never leave a dev server orphaned.** On Windows, killing the shell does
  not kill child node processes. Let `npm run e2e` finish or stop it
  explicitly. `reuseExistingServer` is off on purpose — do not turn it on, and
  do not add a script that kills whatever holds the port.
- **No life-as-code here.** Plain repo by decision.

## Secrets and environment

- `SESSION_SECRET` signs the identity cookie and hashes device tokens:
  `wrangler secret put` in production, `.dev.vars` locally. `sessionSecret()`
  throws rather than fall back in production.
- "Production" is `ENVIRONMENT = "production"` in `wrangler.toml`, never the
  hostname. `npm run dev` and the e2e webServer pass
  `--var ENVIRONMENT:development`. A local "SESSION_SECRET is not set" means
  that override is missing — do not fix it by weakening `sessionSecret()`.

## Identity model

- One invite code per group, PBKDF2-hashed with a per-group salt, normalized
  (case, whitespace) before hashing. Never compare codes raw.
- The signed cookie names `{groupId, memberId}`; `currentSession` checks the
  member row on every request. A device token in localStorage, HMAC'd in
  `members.device_token_hash`, rejoins a browser whose cookie is gone.
- Failed joins are throttled per IP in `join_attempts` (10 per 10 minutes);
  only the IP's HMAC is stored. **Nothing clears the bucket** — a success
  once did, and a room of one's own made that a reset button. **Every word
  tried at opening a room or changing a word counts too** ("taken" is an
  answer), checked before the lookup.
- **A write or the socket from another origin is 403** (`crossOrigin` in
  `index.ts`): SameSite=Lax trusts every `*.marcportal.com`. No Origin is
  allowed (scripts, tests); localhost outside production. The Worker deletes
  every `X-Dads-*` the client sent before setting its own.
- **A second device is only ever added by a link from the first**
  (`POST /api/link`, ten minutes, one use, HMAC'd; `POST /api/link/claim`;
  `member_devices` holds the extra device hashes). Joining by name NEVER
  reaches an existing dad: it makes a second one, on purpose. The link is a
  `#link=` fragment, taken off the address bar before anything else, and its
  failures count against the join bucket. Every lookup by device hash checks
  `member_devices` as well as `members.device_token_hash`. **The other way
  round is a code** (`POST /api/pair`, `/approve`, `/poll`; `device_pairs`, 0028):
  a home-screen app cannot open a link made in Safari, so the NEW device shows
  eight characters and a device that is already him types them in. In the installed app (`standalone()`) the way in as himself
  LEADS the door (`pair-nudge`); in a tab it is the quiet button. Every ask
  and every wrong code counts against the join bucket; ten minutes, one use.
  **Only the Worker's 404 (or 400) blames the code**; a 429 and a failure have
  their own sentences, and once a poll says `in` only the session is asked for.
- `scripts/create-group.ts --rotate` UPDATEs hash and salt in place: members,
  archive and board must survive a passphrase change.
- **An invite link carries its own secret, never the code** (the app does not
  know the code). `POST /api/invite` mints 256 random bits, HMAC'd at rest,
  good for a week and many dads. Joining with `{ invite }` fails into the same
  message a wrong code gets. The token is stripped from the address bar before
  the join screen paints.
- **`/i/*` unfurls** (`routes/preview.ts`, `run_worker_first`): the room's
  name, its next night, `og.png` — never a member's name or a line. Replace
  the shell's own preview tags (crawlers read the FIRST `og:title`). An
  expired or invented token gets the plain preview. The name goes through
  `escape()`. `no-store`, `no-referrer`, and it sets the `_headers` headers
  itself. **An invite speaks the language it was sent in** (`invites.lang`);
  NULL (pre-0023) keeps the bilingual line; a saved choice on the device wins.
- **A link that could not be made is asked for again in place** (`useMinted`,
  `LoadFailed` with the sheet's own sentence); the code form never waits on a retry.

## The room (M2)

**Sockets and delivery**

- `/ws` takes the group from the **cookie**, never the URL. The Worker strips
  the cookie and forwards identity in `X-Dads-*` headers the DO trusts. The DO
  is keyed on `group.id`.
- The DO keeps a capped `tail` (500) for backfill and writes every line to D1
  `messages`. **Fan-out happens before the archive write.**
- Clients reconnect with `?after=<seq>&rev=<change>`; `seq` is the dedupe key.
- **A line changing is not a new line**: edits, marks, take-backs, kept or
  pruned pictures are rows in `changes` with a `rev`, and a resume gets what
  each line IS now (`hello.gone/.changed/.media`). 30 days / 5000 rows kept;
  an unknown `rev` gets `fresh: true` and a whole backfill to REPLACE with.
- Leaving is on a 15s grace timer (`leaving` table, one alarm); returning
  inside it cancels the row AND reschedules the alarm.
- Ping/pong is `setWebSocketAutoResponse`, which never wakes a hibernating
  object. Do not replace it with a handled message.
- **A line is delivered when it comes BACK**, not when `ws.send` did not
  throw: every chat frame carries a `cid`, the sender's outbox holds it until
  the echo, and closes its own socket after 8s unanswered.
- **A repeated cid is answered with the line it already became** (`postedCids`,
  5 minutes, `echo()`); one since taken back gets `error` `gone`.
- **Every `IN (…)` goes through `chunks()`** — D1 takes ~100 bound
  parameters, and an unchunked one in the hello path means a reconnect loop.
- The outbox is bounded: 20 lines, 3 tries each, and an `error` drops only
  the line it NAMES by `cid`. A refusal with no cid leaves the outbox alone.
- The composer stays live while the socket is down.
- **The seen mark is the DAD's, not the phone's** (`members.seen_seq`, 0032).
  `{ t: 'seen', seq }` is written forward-only (`seen_seq < ?` in the WHERE,
  `group_id` and `gone_at` beside it) by `room/seen.ts`, then relayed to his
  OTHER sockets only, after a write that moved it. Nobody else is ever told.
  `hello.seen` is his own mark, from the same members read as `hello.members`.
  `room.memory.seen` spares a D1 write for a mark no further.
- **`sending` comes off in a `finally`**: `fetch` rejects on a network hop.

**Taking back, editing, replying**

- `{ t: 'retract', id }` → `{ t: 'gone', id }`. Only your own, only `chat`
  and `prompt`. The archive is the authority, the tail consulted too. The
  attached media goes with it, blob and record. No time limit. Refusal is
  silent. **Not optimistic**: the line stays until the room says it is gone.
- **Editing has retraction's authority and honesty**: own lines, never to
  nothing, not optimistic. The composer keeps his words until the line comes
  BACK changed (waits `ACK_GRACE_MS`); a resume that shows his new words
  settles it. Only `edited_at` is kept.
- **A reply carries a SNAPSHOT** `{id, name, body}` (tail first, then archive),
  cut to `REPLY_QUOTE_LENGTH`, only of typed lines; an unknown id posts the
  line without a quote. A quote goes nowhere on a tap.
- **A quote survives an edit, not a retraction**: `unquote()` clears it in
  tail and archive; clients work it out from the `gone` frame.
- A quote is a card in its dad's colour (`Quote` in `Lines.tsx`), coloured by
  name (`useMemberNamed`); the composer's reply strip is the same card.
- **Reply and Edit are the composer's state, held in `Room`**, never both.
  The state is set on select; **focus moves once the menu has closed**
  (`onAway` from `onCloseAutoFocus`). Do not defer the whole action.

**Marks**

- `MARKS` (protocol.ts) is the allowlist, checked in `parseClientFrame`. The
  row shows six: `REACTIONS` defaults, displaced FROM THE END by what he uses
  (`favourites.ts`, per device). Defaults keep their order.
- Rows live in D1 (0014), hydrated on backfill, never in the tail. The PK is
  the whole row (same mark twice takes it off); `message_id` cascades.
- Marks render only when there are some. A mark is optimistic; a retraction
  is not.
- **Holding a mark says who put it** (`Mark` in `Marks.tsx`, `mark-who`):
  `HOLD_MS` on the mark's own timer, or a right-click; faces and names on a
  popover. The mark default-prevents its pointerdown and contextmenu so the
  line's Radix long press stands down, and swallows the click that ends the
  hold (`held`). A tap is still a mark of your own.
- **The menu is capped by `--radix-popper-available-width`**, never a fixed
  width; marks wrap. Pinned by an e2e at the far edge.
- `MarkRow` in `Marks.tsx` is the one row of six and a "+". Emoji button only
  where there is a mouse; double CLICK marks on a mouse.
- **On a phone a tap on the words is nothing** (since 2026-11-01; a row of
  marks used to open on it). The long press is the menu, with the marks in
  it; the swipe is the reply. Do not bring the tap row back.

**The line menu and presses**

- **On a phone a swipe right on a line is a reply** (`swipe.ts`, pure;
  wired in `Lines`): `touch-action: pan-y` on `.line` keeps up-and-down the
  browser's; the first ten pixels decide; the line follows the thumb by an
  inline `translate` (never state), the arrow (`swipe-reply`) fades in on
  `--swipe`, it buzzes once at `SWIPE_ARM_PX`, and the lift's click is
  swallowed. Touch only: a mouse drag selects words. E2E drives it through
  CDP touch events.
- `LineMenu` is a Radix context menu, wrapping only chat and prompt lines.
  The destructive item ARMS on first select (`preventDefault`), fires on the
  second.
- **On a phone a long press is the menu and nothing else**: `.lines` is
  `user-select: none` and `-webkit-touch-callout: none` under
  `pointer: coarse`; the click after a long press is swallowed (`notATap`),
  never "a click soon after". The "a menu is open" flag comes down when an
  open menu UNMOUNTS.
- A voice note is the app's own player (`VoiceNote`); it seeks past the end
  once on load because Chrome's recordings report no duration.
- The page behind an open line menu is `inert`; marks in the menu are
  `menuitemcheckbox` (`MarkRow inMenu`).
- A continued line's clock is hidden by `.line .when` (which owns
  `display: flex`), not fought by a utility.
- **The list is one Tab stop; the lines are a roving focus.** `ol.lines` is
  `tabIndex 0` and hands a KEYBOARD focus to the newest typed line (a press
  is not moved: `pointing`); lines are `tabIndex -1`. Arrows, Home, End move
  between chat/prompt lines; Enter, Space, Shift+F10 and the menu key
  dispatch a `contextmenu` at the line's left (Radix anchors there); Tab
  leaves the list (`beyond`). **Shift+Tab landing on a control INSIDE the
  list from outside goes to the newest line** (`backTab`, that key only: a
  closing menu or sheet keeps putting focus back where it was; the attach
  button between the field and the list keeps its place). The ring sits inside the line
  (`.line:focus-visible`).
- **On a phone a tap in the list moves no focus** (mousedown prevented under
  `pointer: coarse`, not on players or fields): WebKit gave a tapped mark's
  focus to the line and the keyboard dropped. **A tap on nothing with the
  field focused puts the keyboard away** (`onTapAway`, in the ol's `onClick`,
  after the line's swallowing capture).
- **Arrivals are read in a polite `role="log"`** (`data-testid="log"`, sr-only,
  last five, one `<p>` each) from `announce.ts` (pure): never the backfill,
  never his own, only while `view === 'talk'` (`onArrived`, from the same
  `settled` boundary the easing uses).
- **A picture is named for its sender** ("A photo from Sam", `view.title`),
  on the line, in the viewer and on a search result; a file name is never
  alt text. **So is a voice note's play button** ("Play the voice note from
  Sam", `voice.play_from`); the bare name is only for no known sender.

## Dad night (M3)

- `src/shared/dadNight.ts` is pure and the only place instants are computed.
  A slot is `(weekday, "HH:MM", IANA zone)`, never a timestamp. Do not
  "simplify" it to a stored UTC time.
- **A night repeats or happens once, and `date` is the whole difference**
  (civil date in the group's zone). `weekday` is DERIVED from the date on the
  way in.
- **`stillToCome(night, now)` is the test, not `night === null`.** A passed
  one-off is never cleared; `nextStart` returns null and the card becomes the
  calendar.
- **The day picker carries a legend** (can / might / can't / today) and marks
  today with a dot (`data-today`).
- **The calendar is the poll; there is no poll table** (`night_votes`). Open
  exactly when there is no night still to come. A tap cycles can → might →
  can't → nothing said. Locking a day in goes through `writeNight` and deletes
  every vote. Any dad locks it in; no rule does it for him.
- **Nothing about the night or the poll is said in the room**; open screens
  hear a `poll` frame (a nudge to re-read).
- **An arranged evening is edited AS a date** (date field; server derives the
  weekday). **"Can't do that night"** calls it off, armed, and the sheet
  becomes the calendar. Calling one off is not clearing a standing night.
- A one-off `.ics` gets no RRULE and its own UID. `GET /api/night.ics` is a
  TZID and an RRULE, no VTIMEZONE.
- **RSVP has three answers** (`in`/`maybe`/`out`). `coming` still rides on the
  wire and `PUT /api/rsvp` still takes `{ coming }` — `public/sw.js` answers
  from the lock screen and a home-screen app can go days between reloads.
- Home's three answers are ONE segmented control (`home-answers`), all on
  screen from the start; "Can't" is ink, not red. The night sheet uses the same
  (`Answers.tsx`). "Full table" shares the countdown's line only when there is
  one.
- **Two consecutive RSVP lines from one dad are one change of mind**
  (`supersedes` in `messageGroups.ts`).
- `rsvps` and `night_items` are keyed on the OCCURRENCE (`occurrenceOf`,
  never from the client). Items: any dad adds, only the author removes (the
  `member_id` in the DELETE). No status, no ticking off.
- **One alarm, multiplexed**: `schedule` (`night_start`, `night_end`,
  `night_remind`) beside `leaving`; `rescheduleAlarm()` arms the earliest.
  Anything new that wants a timer goes in `schedule`. `ensureNightScheduled`
  arms reminder and start together — no early return between them.
- `night_remind` (24h out) and `night_start` push to phones that asked and say
  nothing in the room. `night_end` does nothing but must stay armed: it holds
  the schedule inside the window. Setting a night mid-evening arms its end.
- Any dad sets the night (no admin). `PUT /api/night` writes D1 then tells the
  DO. It is set from home's card, not Settings.
- The standing-night form is collapsed behind `night-standing`; with no night
  it REPLACES the calendar when opened (state lives in `Night`).
- **Every label in the night sheet needs `{ exact: true }`** — thirty
  calendar labels say "…day". The poll's time field has no `aria-label`.
- **A failed press in the night sheet says so under what failed**; a topic
  leaves its field only once saved, and a failed re-read keeps what is shown.
- The night sheet opens on a leaf (`NightLeaf`); who is coming is one line per
  answer, faces first (`rsvp-who` keeps the words specs read).

## Other nights (events)

- **An event is a one-off beside the dad night, never a kind of it.** `events`
  and `event_rsvps` (0026) are their own tables; dad night, its RSVPs, its
  poll and its `.ics` are untouched. Do not fold the two into one model.
- **Date and time are the source, `starts_at` is derived.** A civil date, a
  wall-clock time and the `tz` it was made in; `parseEventInput`
  (`shared/events.ts`) is the only place the instant is computed. An edit
  keeps the event's own zone.
- **Any dad makes one; only its author edits or cancels** (the `member_id` in
  the WHERE, as with night items). Cancelling is armed. Answers are the night's
  three, and a departed dad's are not shown.
- **Nothing is said in the room.** Writes send a `stir` with `what: 'events'`
  (`eventsPulse`); a GET never does.
- **One timer, `event_due`, for every event** in the shared `schedule` queue.
  It is armed at the earliest unsent push and the DO reads D1 when it fires
  (`room/events.ts`). `reminded_at`/`started_at` are stamped before sending.
  An event made less than a day out is stamped reminded at birth.
  `ensureNightScheduled` checks only the night's own kinds — it used to ask
  whether _anything_ was armed.
- **No answer buttons on an event's push**: `sw.js` files them as the NIGHT's
  RSVP.
- **Home gets one line, in the invite row's slot**, for the nearest event
  within ten days (`home-event`); the invite row wins in a room of one. It is
  a pointer to the calendar, not a second question.
- The calendar is a menu row (`menu.events`), not a switch.
- **A calendar (this one and the poll) whose FIRST read failed says so, with "Try
  again"** (`useCalendar`, `LoadFailed`); a failed re-read stays silent.

## Prompts (M4)

- **A room's first question is a light one** (`OPENERS` in `promptPick.ts`, by
  id). **"Another question"** (`POST /api/prompt/another`) overwrites today's
  `prompt_days` row, only while nobody has answered it; it is not a re-roll of
  the hash.
- The curated 100 are in `migrations/0003_prompt_library.sql`. **Adding to
  the library means a new migration, never editing that one.**
- **A question lasts a WEEK** (changed from daily, 2026-10-29). The pick is
  `hash(groupId + monday) % poolSize`, written to `prompt_days` with the
  week's Monday as `day` (`mondayOfDay`) and never recomputed. The week turns
  at the **group's** Monday midnight. `todaysPrompt` keeps its old name.
- **A question, a list or a row's answers that did not load say so, with "Try
  again"** (`LoadFailed`); only a press asks again, never an effect. `null` from
  `GET /api/prompt` is no question, not a failure. A failed add keeps his words.
- An answer is a `messages` row of kind `prompt` with `prompt_id`; the DO
  resolves today's prompt itself.
- **Every new DO tail column needs a `PRAGMA table_info` check** in
  `initStorage` — `CREATE TABLE IF NOT EXISTS` does not add columns.

## What the two sheets got wrong

- Today's answers are under today's question, on a card.
- The field under today's question says it adds to the POOL (it is not the
  answer box).
- The 1–5 says which end is which on screen; it is one segmented control with
  each segment's word in its accessible name.
- Every field has a visible label; a placeholder is not a label.

## The board (M5)

- `src/shared/week.ts` is pure ISO-8601 weeks in the **group's** zone. Do not
  replace it with "day of year / 7".
- One check-in and one commitment per dad per week (unique index, upsert).
  Changing a commitment resets its outcome.
- **Nothing is listed until somebody has posted**: no "Nothing yet" roll call
  and no "Everyone, this week" before the first line.
- **Everything on the board is group-visible**, own row included. Dads with
  nothing down share ONE line of faces (stops at five, "+n", names sr-only).
- `pending` scans back through the shown weeks. A dad closes only his own
  commitment.
- **A failed save says so, keeps what he typed and re-reads nothing**; a failed
  re-read keeps the board, and a commitment that saved is never sent twice.

## The table (M6)

- Jaffre is framed cross-origin (no XFO, no CSP, no cookies; identity is an
  HMAC token in localStorage).
- The menu row and the panel say what it is (cards for four); the lobby inside
  the frame is jaffre's own, in another repo, and still shows its own code.
- Embed URL is `/?name=…&from=dads#room/<code>`, **never** `/join/<code>`.
- `groups.jaffre_room_code` is minted once, then read back, **never the
  bare slug** (the name is on every invite preview). **A new table is
  a new code** (`POST /api/table/new`, `freshTableCode`, armed, any dad), and
  every screen re-fetches on a `stir` with `what: 'table'`.
- Names are cut to jaffre's twenty (`tableName`); nudges and crowns compare on
  the cut name.
- **`event.origin !== JAFFRE_ORIGIN` is the whole security boundary.**
- Only `turn` does anything in the room (a push to that dad, once per 3
  minutes); the rest are the panel's `table-note`. Quiet seats never become
  lines.
- **The table stays mounted once opened, and is not mounted until first
  opened** (`tableEver`). Unmounting restarts the game. Prompts and board do
  NOT stay mounted.
- **A table that could not be fetched is asked for again** by "Try again" or by
  reopening the panel (`askAgain`, one at a time), only while `table` is
  `null`. Closing and reopening a loaded table fetches nothing.
- A frame silent for `SILENCE_MS` is the Safari case: offer the own-tab link
  and a retry above the frame.
- `reconnecting` claims the status line only when nothing else holds it.
- jaffre's half is `jaffre/apps/web/src/embed.ts`; the two share no code.
- **Whoever won the last game wears gold** (`groups.champions`, `winners` on
  `game-over`, human names only). Same crown within a minute is dropped,
  claimed in memory BEFORE the first await (`crownClaim`). `--gold` is audited
  at 3:1.
- `.table-frame` is a flex column, not grid rows.

## Two languages

- FR and EN, per dad, per device. What a dad TYPED is never translated.
- `src/shared/dictionary.ts` holds every string; pure so tests import it.
  `test/i18n.test.ts` keeps the sides level. The French is casual Québécois
  ("Ça a pas marché", "t'es ici").
- **A key nothing asks for is deleted, from both sides**
  (`test/dictionary-use.test.ts` reads `src/`). A key finished at run time goes
  in its `RUN_TIME`, as narrow a prefix as will do, with the reason; `sys.*`
  stays whole.
- The room's own lines are facts: `said.ts` / `messages.meta`; `body` keeps
  the English for rows without meta.
- The curated prompts carry `body_fr`; `promptText()` falls back.
- Counts need `plural(lang, n)` (French keeps the singular for zero).

## Light and dark

- The OS is the default; `[data-theme]` is an explicit override.
- The override blocks repeat the palettes; **`npm run audit:contrast` fails
  if they drift.**
- Theme, language and text size are stamped on `<html>` by `index.html`'s
  pre-paint script. **Text size is per device** (`dads.text`, `textSize.ts`,
  parsed in `textSizeValue.ts`; unknown → normal), a segmented control
  (`text-size`) under the theme in Settings.
- **`prefers-contrast: more` is one rule made of the tokens** (muted 80% to
  ink, `--border` = `--border-strong`), after the override blocks. Never give
  it hexes of its own: the audit does not read it, and only a mix of audited
  tokens is safe unaudited.

## Look and feel

- **Tailwind + Radix + lucide on our own palette.** `src/web/ui/` is the kit:
  `Button` (plain, primary, quiet, danger; sm/md/lg/icon), `Sheet`, `Switch`,
  `Tabs` (inside a sheet only), `cn` (a caller's class beats the component's).
- The palette is `tokens.css`, handed to Tailwind via `@theme inline`.
  Nothing in `tokens.css` is per-component colour.
- **No rule dresses a bare element.** Do not add an element selector back.
- **Hand-written CSS lives in `@layer components`.** An unlayered rule beats
  every utility. A layered rule cannot beat an element's utility either — move
  the property into the stylesheet rather than fight it.
- An icon-only control carries `aria-label` plus an sr-only span.
- **A control is 44px** (kit default). `sm`/`iconSm` only inside the
  conversation. `lg` (3.25rem, 17px) is the one action on a sheet; `FIELD`
  matches it. Sheet and door text is 17px; the conversation is untouched.
- Menu and switch rows are 64px at 1.125rem; sheet headers top out at
  `text-3xl` (a `clamp` on `dvh`).
  Check at 390px in French.
- **Every choice of a few is one segmented control** (`TRACK`, `segment()` in
  `Toggles.tsx`).
- Lucide is kept (Phosphor considered and declined).
- **"Ink and Salt" palette.** Changing a hex means FIVE places: `tokens.css`,
  `index.html` (two theme-color metas and the pre-paint script),
  `src/web/theme.ts`, `public/manifest.webmanifest`, `public/icon.svg` (then
  `npm run icons`). An e2e pins the dark `--bg`.
- **One webfont** (Bricolage Grotesque 700, latin, self-hosted, preloaded
  `crossorigin`) via `.display`, on names, titles, home's day and hour, and the
  door. Nothing a dad reads a sentence of changes face.
- Plain for words: no gradient, shadow, pill, uppercase label, badge.
- **It moves**: the motion section at the bottom of `tokens.css` is the whole
  of it. A press answers inside 100ms, an arrival inside 300. **All motion
  stops for `prefers-reduced-motion`** (the a11y suite runs that way). Only
  lines that ARRIVE ease in, never the backfill.
- **The glasses are the symbol** (`Logo`: `on`, `live`, `glint`; `Glasses`).
  - **The splash** (`Splash.tsx`): ONE screen-sized SVG where only the mark
    scales (a scaled big ground crashed Chrome), driven frame by frame from JS
    (Chrome does not repaint a CSS-animated mask). **What it DOES runs on
    timers, never animation frames.** `PACE` holds both films: opening through
    the left lens, smoked; "go and talk" quicker through the right, clear.
    `onCovered` switches the screen underneath.
  - **`entering` is a COUNT** and the splash is keyed on it, so every press
    is its own film. `home.spec` holds the clock still to test it.
  - Going back has no animation.
  - **Every face wears his glasses** (`Face` draws them; `data-glasses`). His
    pair is `members.glasses` (NULL = shades), allowlisted by `GLASSES`, read
    from D1 whenever a `member` frame is sent. The app's own mark always wears
    shades.
  - **The room's frame can beat the HTTP response** by a few milliseconds. `You`'s
    `pick()` once set its preview AFTER the room had already announced the new face,
    so the preview was never cleared and his own face never wore its fit (a preview
    is drawn without one). It now skips the preview when the room's face changed
    while it waited; `prefs.spec` delays the response to pin it. Any "await the
    request, then set local state the room's frame also sets" has this shape.
  - **Fit** (`members.glasses_fit`, `GlassesFitter`): `{x, y, s}` clamped by
    `parseFit`, only over a photo, cleared when the photo changes, applied
    with CSS `translate`/`scale` (never `transform`). The fit area refuses
    `dragstart`.
  - Arrival is a face popping in with a ring (`face-arrive`); its timer is not
    tied to the effect's cleanup.
  - Every dad has a colour (`dadColour.ts`: one of twelve, the one he picked
    beside his name in Settings (`ColourPicker`, `members.colour`), else one of
    the first six by the hash of his id), audited as
    TEXT in both themes.
  - A full table (four) plays once per evening per phone
    (`dads.full.<occurrence>`) on a counter that never resets.
- The menu is one grouped list (`ROW` in `Menu.tsx`, focus ring inside);
  `ITEM` is for boxed rows elsewhere.
- `border` separates; `border-strong` makes a control findable (WCAG 1.4.11).
- The message list is bottom-anchored with `margin-top: auto` on its first
  row, not `justify-content: flex-end`.
- `src/web/messageGroups.ts` turns messages into rows; keep rendering dumb.

## Production (M8)

- Live at **dads.marcportal.com**. D1 `dads`
  (`85eeefc6-39ed-4189-b2ea-a4c58dc8649c`).
- **The Workers runtime caps PBKDF2 at 100,000 iterations; local workerd does
  not.** `test/auth.test.ts` pins it. Local agreement is not production
  agreement for any crypto parameter. Changing the count invalidates every
  invite hash.
- `npm run deploy` by hand; migrations first with `npm run migrate:remote`.
- `npm run backup` writes every D1 table to `backups/` (not R2 blobs);
  `npm run backup:r2` copies the two kinds that cannot be taken again — faces
  and kept pictures, keys from D1 — into `backups/r2/`. **The
  list is `src/shared/backupTables.ts`; a migration that adds a table fails
  `test/backup.test.ts` until it is listed there or excluded with a reason.**
  `npm run backup:verify` restores a backup into an in-memory SQLite built from
  `migrations/` and compares row counts.
- **`test/sql-audit.test.ts` reads the Worker's source.** Every variable `IN (…)`
  goes through `chunks()` (`shared/chunks.ts`), every statement over a group's
  table names `group_id`, every read of `members` mentions `gone_at`. An
  exception is an allowlist entry with its reason beside it, never a loosened
  test.
- **`npm run audit:bundle`** holds the gzipped entry, stylesheet and total to
  `scripts/bundle-budget.json` (CI, after the build). Raising it is a visible
  line in a diff; `-- --update` re-baselines at +10%.
- `npx wrangler tail --format json` shows what threw.
- **The app reports its own failures** to D1 `oops` (0025); `npm run oops`
  reads it. The Worker's top-level catch and the DO's `noted()` (records,
  then rethrows) write `worker`/`room`; phones `POST /api/oops` (`report()` in
  `src/web/oops.ts`), open to the door, 30 an hour per dad, 30 days kept.
  **A report never carries what a dad typed.** Report a fault, not a choice
  (a refused microphone, a `gone` echo, being offline are not reports).

## The call (voice and camera)

- **Perfect negotiation**: both sides open, `negotiationneeded` offers,
  `polite = me > them`. A camera toggle needs a fresh offer.
- `failed` calls `restartIce()`, never tears down.
- `/api/ice` is fetched once per call (memoised); STUN always, TURN a bonus
  (`TURN_KEY_ID`/`TURN_KEY_API_TOKEN`, key `dads-key`), never errors.
- Every remote `<video>` is muted; sound comes from `<audio>`.
- Full mesh; signalling rides the room's websocket; the DO names the sender.
- Candidates that outrun their description are queued.
- Mute disables the track, never removes it. Mute travels over the wire.
- `inCall` lives on the socket attachment.
- **Switching camera is `replaceTrack`, never remove-and-add** (`switchCamera`):
  no renegotiation, no flicker; the new track goes into the SAME local
  `MediaStream`, and the self tile is handed it again (`swaps`). `facingMode`
  is always `ideal`, never `exact`. A lens that will not open changes nothing;
  a busy one (`NotReadableError`) lets the old go first. Offered only with the
  camera on and more than one camera, or a coarse pointer.
- **A camera that opens late is put down** (`toggleCamera`): after the await, if
  `local.current` is not the stream he pressed it on, the track is stopped and
  nothing is said. **One request at a time, the switch included** (`opening`, which
  holds the STREAM, not a flag, so a new call's button is never dead). One that
  will not open says so under the buttons (`call-camera-error`: denied or
  failed) and the call carries on. `join` stops a microphone that answers after
  the hook unmounted (`mounted`).
- **Only his own front camera is mirrored** (`scale-x-[-1]` on the self tile
  while `facing === 'user'`); a remote tile never is.
- **Hanging up is red and filled** (`look="dangerFilled"`, paper on
  `--danger`, audited). **In the conversation's header, on the call, the
  phone hangs up** (`call-hangup`, "Leave — n on the call", the count kept
  in its name for WCAG 2.5.3). Home's chip still only goes to the
  conversation. Two buttons are called "Leave" on a call: scope e2e to
  `getByTestId('call')`.
- **What lives where**: `useCall.ts` is wiring (mic, camera, links,
  signalling, the return); the decisions are pure in `callAway.ts`
  (`pickPip`, `callSessionText`, `linkVerdict`, `callDropped`); what the
  system is told is `mediaSession.ts`.
- **The phone knows there is a call** while `state === 'in'`: Media Session
  metadata (room name, "On the call", `/icon-192.png`), `hangup`,
  `togglemicrophone`, `togglecamera`, `setMicrophoneActive`/`setCameraActive`
  kept in step, all cleared on leave. Every call guarded.
- **The picture that floats** is `pickPip`: enlarged, else speaking, else the
  first showing; never his own; none with no picture. Chrome's
  `enterpictureinpicture` and the one "Keep in view" (`call-pip`, on that
  tile only, only where `pictureInPictureEnabled`) float the same one.
  Coming back exits it.
- **Nothing is paused on `visibilitychange`.** The `<audio>` list is ONE list
  keyed by the dad (two lists remounted it when a camera toggled). On return:
  `failed` restarts, `disconnected` past 10s (`downSince`, first seen) restarts,
  `closed` is dropped; 8s later, off the roster or others with nothing
  connected is `call-dropped` ("tap to rejoin" → `rejoin()`), never a silent
  "in".
- **A new socket re-announces the call**: the room hangs a dad up when his
  socket closes, so on `connection` going back to `open` while in, `useCall`
  drops its links and sends `call` join with his mute.
- Headless Chromium never hides a page (another page in front, a minimised
  window, focus emulation: all still "visible"); e2e overrides
  `visibilityState` and dispatches the event. Media Session and PiP are proved
  through an `addInitScript` spy.
- e2e uses Chrome's fake devices; whether a human hears a human is untested.

## Home

- **The app opens on home, and home asks ONE question**: are you coming.
  Anything proposed for home has to displace the night or the door. The one
  exception: closed in the conversation and reopened within 12 hours, it opens
  in the conversation (`viewMemory.ts`, per device and room).
- **With no evening to come, it asks "when's the next one?"** with the two
  best days as leaves (`NextDays.tsx`); the month grid stays in the sheet.
- **Home is the card, the door, and Settings in the corner**
  (`home-settings`). **The invite lives inside Settings** (`settings-invite`,
  the second row of its list).
  Everything else is behind the conversation's Menu. There is no Dad night
  row; the card IS the night (`dad-night`). Beside Settings, "What this is"
  (`home-about`): the door's own sentence, "say if you're coming", then
  one plain line per feature (`ABOUT_FEATURES`), each with the icon the app
  already uses for that thing. Add a line when a feature ships; no marketing
  words.
- e2e helpers (`e2e/talk.ts`, mirrored in `prod/names.ts`): `talk`, `home`,
  `menu`, `settings`, `invite`, `night` — idempotent.
- The card is the one place with `--radius-card`/`--radius-control`, on
  `--bg-soft`. **Shapes are passed as Tailwind classes, not CSS.**
- **The door is a speech bubble**; its radius is `rounded-[2.25rem]!` and
  `rounded-bl-[0.5rem]!`, IMPORTANT on purpose (tailwind-merge does not
  know `rounded-app`). `Logo.tsx` is `icon.svg` minus the square, in
  `currentColor`.
- **Home is a VIEW, not a route** (`data-view` on `main.room`); the stage is
  hidden with CSS, never unmounted. **But the conversation is the first back
  layer over it** (`useBackCloses(view === 'talk', goHome)` in `Room`): back
  from the chat is home, back from home leaves. Sheets stack above it.
- **The unseen count is DERIVED from the seen mark** (`seen.ts`), never
  tallied. **One mark per dad**: this device's copy in localStorage and the
  room's (`hello.seen`, `seen` frames) meet in `reconcile` (the further one).
  `useSeenMark` keeps the mark, divider, title and badge; `useSeen` is the
  list and calls `read`. A send is at most once a second, flushed on
  `pagehide`/hidden. A dad new to the room on EVERY device starts at the
  newest line; an empty room starts at nought once `ready`. A line is unseen
  unless `view === 'talk' && !tableOpen`.
- Going in clears the door's count; read through a ref.
- **Home is live**: it re-reads the night on the newest `rsvp`/`item_added`
  stir, not on any line.
- **Home never asserts a fact it has not been told**: `…` until who is coming
  has loaded.
- **An answer that did not save says so in the quiet row's place**, ahead of
  the reminder offer, never on a row of its own. The row comes back on the next
  press, the next good re-read of the night, or after `FAILED_MS`.
- The header has two shapes. On home: name, head-count, Settings. In the
  conversation: back, head-count, night line, call, Menu; the name is the h1,
  sr-only there. The header does not repeat what home says.
- The way back is its own control; its hit area reaches up, never down.
- `.quiet` is muted; `.error` is danger.
- The table is offered only from the conversation.

## A room of your own

- **Anybody at the door can open a room**: three per address per day (its own
  `join_attempts` bucket), a four-character floor, a word unique across rooms.
- **The word is a fingerprint** (`invite_code_lookup`, normalized word HMAC'd
  with the Worker secret, UNIQUE); PBKDF2 only verifies. Rooms made by the
  script carry NULL, are found by the bounded scan, and learn it on the first
  join. **Do not put the production secret on a laptop.**
- Two rooms cannot share a word (SELECT for the message, UNIQUE for the race).
- The door offers opening a room under the question, and not at all to a dad
  who followed an invite link. Opening a room lets him in on the same submit.
- **The word is the creator's to change** (`PUT /api/rooms/word`) and **the
  room is his to hand on** (`PUT /api/rooms/owner`, one way, armed with the
  name). The app can never show the current word. Changing it kills the
  outstanding invite links. Owner rides the socket (`owner` frame).
- A genuine arrival broadcasts a `member` frame.
- **A phone can be in several rooms**: `POST /api/rooms/mine` lists them by
  device token; `/switch` mints the cookie or 403s. **Switching reloads.** The
  rooms sheet also holds "start a room" and "join with a word".
- **"Join another room" says why it failed and never makes up a name**: the
  door's sentences (`joinMessage.ts`), except a wrong word, which stays
  `rooms.bad_word`. The name starts as his current one; emptied, nothing is sent.
- **A switch that dropped is a refused one** (`rooms.failed`, the rows free
  again), and **a list that did not load says so, with "Try again"**
  (`LoadFailed`): `fetchMyRooms` throws, an empty list is never a failure.
  Joining and starting a room do not wait for the list.
- **A dad can leave, and the creator can take one out** (0024).
  - **Gone is a mark, never a delete** (`members.gone_at`). `depart()`
    overwrites the device-token hash with `gone:<id>` (NOT NULL, unique per
    group), drops push subscriptions, RSVPs for nights still to come and poll
    votes, and tells the room, which sends `removed`, clears the socket
    attachments (no grace, no second "out"), closes them and broadcasts
    `departed`.
  - **Every query meaning "the men in this room" filters
    `gone_at IS NULL`**: session, device-token rejoin, rooms list, handover
    target, nudges and crowns, the board's empty rows. `hello.members` KEEPS
    him with `gone: true` for his face; client pickers filter it. **A new
    query over `members` has to decide which of the two it is.**
  - Removing is the creator's, and nobody's in a room with no creator. The
    creator cannot leave while anybody else is in (409 `hand_over_first`).
  - The word still opens the door; the creator's fold says so beside the word
    form. A removed dad lands on the door told why; one who LEAVES does not
    (`leavingRoom()`).
  - **A socket refused before it opened asks `/api/me`**, and a 204 is
    `removed`: a phone asleep at the time never hears the frame.

- **One name for the key: "the word"** (EN) / "le mot" (FR), on the door, in
  Settings and in the new-room form. Never "code" in a string a dad reads
  (jaffre's own lobby says its own thing). e2e labels are `The word` / `Le mot`.
- **A new room is offered a generated word** (`shared/roomWord.ts`, two words
  and three digits, a die beside the field for another). It is a default, not
  a rule: the server floor (`MIN_CODE_LENGTH`, four) is unchanged, and words are
  global — unique across every room, the door takes a word and nothing else.
- **A room of one leads with a three-step row** (`home-start`: invite · days ·
  say hi, `startSteps` in `shared/`), in the one slot the lone invite button had,
  gone when anybody else is in. Nothing is stored: each tick is read off a fact
  (others here, a night still to come, a line of his). `home-invite` is still the
  first button and opens the invite sheet. The row carries `mb-8` so the door's
  face, which stands up out of the bubble, does not land on it.

- **A room can be deleted, by its creator, by its name** (`POST /api/rooms/delete`,
  `deleteRoom`): R2 `faces/<group>/` and `<group>/` FIRST, then `DELETE FROM groups`
  (everything cascades; `oops` by hand), then the DO's `/dissolve`. Blobs first so a
  failure leaves a retryable room, not orphaned pictures. A new table with a
  `group_id` must cascade or be added there.

- **Two logs prune themselves on the write**, as `oops` does: `presence` keeps
  90 days (the log reads sixty rows), `join_attempts` drops any bucket whose
  window began over a day ago (0029 indexes it). Do not add a sweeper.
- **A dad can download his own words** (`GET /api/export`, from HIS profile only):
  his lines, answers with their questions, check-ins and commitments. Never
  anybody else's; `attachment`, `no-store`.

## The three switches

- **The switches are the CREATOR's.** A room with no creator (`created_by`
  NULL) keeps them everybody's — that is not a gap.
- The night, board, poll and keeping a photograph are NOT the creator's.
- A switch is not news. **A switch is a boolean or absent** (else 400).
- **A switch or a sign out that did not go through says so** in Settings, in a
  line that takes no room until then; the door comes only once `leave()` succeeds.

## What is in the room, and where

- `Room.tsx` is the wiring. `RoomHeader` (structural overflow rules live with
  it), `Lines` (dumb), `Composer` (owns its draft), `Sheets` (lazy-loaded,
  preloaded after home paints by `preloadSheets`, failures stay inside the
  sheet), `useSeen`. The divider-landing effect stays in `Room`.
- `useFreshBuild` takes a FUNCTION; the composer writes `busy` into a ref
  during render.
- **`RoomDO` is the object's surface only**; the rest is in
  `src/worker/room/` (`lines`, `changes`, `hydrate`, `presence`, `call`,
  `night`, `table`, `members`, `internal`, `schedule`, `storage`), each taking
  the one `Room`. **Awake-only state is `room.memory`, never module scope** —
  objects share an isolate. The frame switch ends in a `never`.

## An effect behind a hidden screen still runs

- The stage is hidden, not unmounted, so conversation effects fire on home.
  **Anything that measures or moves the list needs `view === 'talk'` in it.**
- Key socket-driven refetches on the KIND of change (`nightPulse`,
  `todoPulse`), never on the newest line.

## Fitting the screen

- **Home never scrolls**: every size is a `clamp()` on `dvh`, tight against a
  measured budget (390×667 has ~10px spare). Change one and re-measure; the
  sizes live in Tailwind arbitrary values where a utility sizes a component.
- Above 48rem home is two columns.
- A row is never under 44px; the day and hour never under 2rem.
- **A grid column is `minmax(0, 1fr)` (`grid-cols-1`), never implicit
  `auto`**, and labels in rows are `min-w-0 truncate`. The words give way
  before a count does.
- A sheet's chrome gives way first; content scrolls. Questions keep only today
  on the first screen, with a question of your own folded behind a row
  (`prompt-add-open`) like what was asked before; the week puts past weeks on a tab.
- **Settings is a short list of four rows, each a leaf** (2026-11-02): him
  (`settings-you`: face, name, glasses, colour, flat), the invite
  (`settings-invite`, opens the invite sheet, the one row in the accent), the
  room (`settings-room`: the three switches flat, then the creator's controls
  folded behind `room-owning`), this device (`settings-device`: language,
  theme, text size, the reminder and quiet hours, `settings-link`), then the
  quiet line with sign out and the build label. Each row carries a one-line
  summary (`shared/settingsSummary.ts`; a joined dad's room row says who
  opened it). A leaf is `ui/Leaf.tsx` (`leaf-back` first, then its h2) and a
  back layer (`useBackCloses`): Android's back returns to the list before it
  closes the sheet. e2e helpers `settings`, `you`, `thisRoom`, `device`.
  The list and the device leaf fit a 667px phone at normal text — measure
  as a joined dad AND as the creator, in both languages. **The room's switches
  are his flips on top of `rooms`** (`flips.ts`): a flip stands until the room
  says the same, so another device's change shows on an open sheet. **The
  device summary is state**: Settings holds `useTheme`/`useTextSize` and hands
  them to `Toggles`; the reminder is asked once per open and `Remind` reports
  its switch up (`onOn`) — a return to the list asks nothing. The device rows
  (language, theme, text size) have no padding of their own: the 50px track
  sets the row.
- **The text size is three steps of the root** (`html[data-text]`, 112.5% and
  125%), so everything in `rem` grows. The rule is "fits at NORMAL": Settings
  may scroll at the larger sizes; home must not (`fit.spec` stamps `larger`
  before load), and the door scrolls down at every size but never sideways.
  Nothing a dad reads may be sized in `px` (the body was, until 2026-11-01).

## The conversation is what a dad typed

- **The room writes no lines.** The old `say()` (the room's own voice) and
  `/announce` are gone; `say` in `room/lines.ts` now posts what a dad
  typed. Each fact has a screen of its own.
- Screens that need to look again get a `stir` frame (`night`, `todo`,
  `table`). **A stir belongs on a WRITE, never a GET.** An open sheet re-reads
  on the stir.
- Push notifications are not the conversation and are untouched.
- `said.ts` and `meta` stay, to render old lines.

## Shape of the room

- **The room is the conversation and the call.** No tab strip. Anything above
  the list must earn its row.
- Everything else is behind the one Menu button; each is a `Sheet` that
  mounts on open. The Menu's mark is about YOU only, said in words
  (`/api/todo`). Its button wears a dot when ANY row has something waiting (and
  that room is switched on), never otherwise; each waiting row has its own dot.
- The conversation's header: room name (display face), faces, `nightShort`.
  **`connection` is a button named "N here" laid OVER the faces**
  (`absolute -inset-2.5`); nothing in a face is part of its name.
- **The room's name in the header is a button** (`room-title`) into "who is in
  it": online dads full, the others dimmed, each opening a profile.
- **A sheet's backdrop dims and does not blur** — a blurred header behind it
  read as a rendering fault.
- **The header has a table button once the table has been opened**
  (`table-toggle`, `aria-pressed`): minimise to the chat or bring it back; the
  frame stays mounted either way.
- The table stays mounted once opened (`data-table="open"`): half each above
  64rem (room widens to 74rem), the room's place below. The conversation
  keeps a 44rem measure.
- e2e `open(page, …)` matches menu items with an anchored regex.

## Finding a line

- `GET /api/search?q=` reads D1, only `chat` and `prompt`. **LIKE, not FTS5**;
  `%` and `_` are escaped (a test pins it).
- **Narrowing is one segmented control** (`find.only`: Everyone / Mine /
  Photos, `?only=`). It only adds conditions to the same rows; anything else is
  everybody's.
- `src/shared/highlight.ts` splits, never substitutes.
- A result goes nowhere; a photo on a result has no `onOpen`.
- **A search that failed says so, with "Try again"** (`LoadFailed`, outside the
  `aria-live` region): the same words and filter, at once. New words or another
  filter abort the retry and take the sentence down.

## Recommendations (phases 1 and 2 built 2026-11-04)

- **A recommendation is a line.** `GET /api/picks` reads `chat` and `prompt`
  lines whose FIRST recognised link is Watch, Listen or Read; there is no table
  of its own, so a line taken back is gone from it, a departed dad's stays, and
  nothing is stored. `shared/picks.ts` (pure) decides: hosts are parsed and
  matched, never found by substring of the address (`notyoutube.com` and
  `?u=youtube.com` are nothing). The SQL only narrows by host fragment
  (`PICK_FRAGMENTS`) and is bounded (`PICKS_LIMIT`, 200).
- **Amazon is book-shaped only**: `/dp/` or `/gp/product/` with an ISBN-10. A
  Kindle (B0…) address or an amzn.to link is not recognised. Do not widen it to
  "any Amazon".
- **The filter asks the Worker** (`?only=`, anything else is everybody's), one
  segmented control (`picks`, `group` named "Show"). The archive has no `seq`;
  the items carry the line's id.
- **Spotify previews go through its oEmbed**, YouTube's way, falling back to the
  page's tags (`spotifyItem`).
- **Cards fetch only when near the screen** (`useNear`, an IntersectionObserver
  a screen ahead): `Linked` is what calls `useLinkCard`, and mounts on approach.
  Before that a card is its plain address, still a link. A tap opens a new tab,
  `noopener noreferrer`; no player in the app.
- **By hand (phase 2): `line_picks`, one row per line** (0033, `message_id`
  PRIMARY KEY, cascades from the message and the group). The first dad to add it
  keeps it (`INSERT OR IGNORE`). A line `pickOf` already recognises gets NO
  row and is not offered in the menu. **A hand category beats the classifier**;
  `GET` is the union (`LEFT JOIN`), and `?only=` is applied in the SQL on the
  resulting category. `url` is the first address of ANY site (`null` for words
  alone, shown as the words, `pick-words`, never translated, no fake link);
  `body` and `addedBy` ride on hand-added items only.
- **`PUT`/`DELETE /api/picks`**: any dad lists a typed line of HIS room (404
  otherwise, 400 for a bad category); only the adder takes his own off (`member_id`
  in the WHERE, a silent no-op otherwise, `pick-remove`, 44px). Each real change
  `stir`s `picks` (`picksPulse`); a GET never does; nothing is said in the room.
  **A line taken back stirs `picks` too** (the row went with it by the cascade).
- **The add box posts an ordinary line** (recommending is saying): the chat frame
  carries an optional `pick`, parsed in `parseClientFrame` (bad value = bad frame),
  held in the outbox so a retry keeps it. The DO inserts the row AFTER the archive
  write (it selects from `messages`), so a failed archive lists nothing; a repeated
  cid is answered before `post` and never doubles. `pickCategories.ts` holds the
  three names alone so the wire does not pull the classifier into the entry bundle.
- **The line menu offers three plain items** under a label (`line-pick`,
  `line-pick-watch|listen|read`), never a submenu. Not optimistic: the status line
  above the composer says "On the list." or that it failed. Removal lives only on
  the sheet. Add box: fold `picks-add-open`, which sends through `seen.sent()` like the composer, field, segmented (`picks-add-<kind>`,
  Read by default), `picks-add-send`, `picks-added`.
- **`useNear` needs `scrollMargin`** as well as `rootMargin`: the sheet scrolls in
  its own panel, and the root margin stops at that clip.
- **A list that did not load says so, with "Try again"** (`useCalendar`,
  `LoadFailed`, its own sentence): the first read of the sheet and of each filter
  (the list is keyed on it). A failed re-read (a stir, a removal) leaves the list
  alone, silently; the filter and the add box never wait on it.
- Testids: `menu-picks`, `picks`, `pick` (`data-category`), `pick-link`,
  `pick-mark`, `picks-empty`. In the Menu with no dot, nothing on home, no push.
  The word "shelf" belongs to the media; this is "picks" in code,
  "Recommendations" / "Recommandations" to a dad.

## Who's here

- **Anyone in the room has a profile** (`GET /api/profile?member=`, `Profile.tsx`),
  opened from a name in "Who's here" (present or not). It only gathers what
  the group already sees: his answer for the night, upcoming events he put up or
  answered, his answers to the questions, his week. A switched-off room leaves
  its part out; a dad who has left is 404. One that did not load says so under the
  way back, with "Try again" for the same dad; `Profile` is keyed on him. A 404
  is `gone`: its own sentence, no button. The in-and-out log has "Try again" too.
- **A name or a face on a line is his profile** (`line-who`, `line-face`):
  "who is in it" opened on him (`profileOf` → `Here start`). Only for a dad
  still in the room (`gone`); a departed dad's name stays text. The name is
  `.who` itself as a button, its accessible name "Sam profile".

- Coming and going is `presence` in D1 (`notePresence`), never the tail. Read
  behind "N here": roster, then the log behind `comings`.
- `PUT /api/me/name` writes D1 then re-stamps his open sockets. A face change
  says nothing.
- **A face is NOT a `media` row**: one R2 object per dad at
  `faces/<group>/<member>`, key on `members.avatar_key`. `avatar_at` is a
  version in the URL (`immutable`, `private`). Cropped to 320 in the browser
  with NO fallback.
- **The message row is `2rem 7.5rem 1fr auto`, every cell placed by hand.**
  A face once per run; the room's own lines start in column 2.
- **Faces come from `hello.members`, not the message.** **`Face` looks a dad
  up itself** (members context, member id only; `photo` prop for a picture not
  yet in the room).
- A dad with no photo is his colour (40% into `--bg`), his glasses and a
  smile. No letters.
- The call is read here too (`data-on-call`).

## Dad-night reminders (push)

- Optional: no VAPID secrets → `/api/push` 503 and no toggle. `npm run vapid`.
- **Quiet hours and a pause are the dad's, across every phone** (`members.quiet_*`,
  `snoozed_until`, 0030; `GET/PUT /api/quiet`; `shared/quiet.ts`). Modelled on Google
  Chat: a pause of 1/8/24 hours and a daily window in HIS OWN zone (the one his phone
  reported, never the room's). **Enforced in one place, `notify()`** through
  `sendable()`; every push query goes through the `TARGET` select, which also holds
  `gone_at IS NULL`. **A quiet push is dropped, never held back and replayed.** A
  half-set or unreadable window fails OPEN (not quiet). Nothing is said in the room
  and nobody else can read it. The UI is a fold under the reminder switch, only once
  it is on; its label says what is in force. E2E fakes the subscription
  (`withReminderOn` in `prefs.spec.ts`). **A time is saved once he has finished
  typing it** (`quietTimes.ts`), one save at a time, its field never disabled by it.
- `src/worker/push.ts` is ported from jaffre (VAPID ES256, RFC 8291 on
  WebCrypto) — `web-push` cannot run on Workers.
- Per device, per dad, never on by default (`push_subscriptions`, keyed on
  endpoint). 404/410 prunes.
- **An endpoint must be https.** **Google's hosts are matched by SUFFIX and
  narrowed by path `/fcm/send/`** — do not re-tighten to the documented host.
- Proving it needs `launchPersistentContext` headed with notifications
  granted.
- `public/sw.js` shows the notification and focuses a tab; it caches nothing
  and intercepts no fetch.
- **A push puts an unnumbered badge on the icon** (`navigator.setAppBadge()`
  in the worker, after showing it — the worker cannot know a count); a tap on
  the notification clears it first. Every call guarded and swallowed: the
  worker never throws. The app owns the number once it runs (`useSeen` clears
  on its first render when nothing is unseen). `test/sw.test.ts` loads the
  script against a stubbed `self`.
- iPhone: only from the home screen (`pushShape()`).
- The day-before nudge carries `rsvp-in`/`rsvp-out` (`RSVP_ACTIONS`, pinned —
  `sw.js` matches the strings by hand); the worker shows only actions it knows.
- **Home offers the reminder once per phone** (`RemindOffer`), right after an
  answer that is not "Can't", in the place of the night's quiet row. Yes or
  "not now" sets `dads.remind.asked`; it is Settings' same subscription.
- **A reminder that did not save says so; a refusal does not.** `enablePush()`
  never rejects: `on`, `refused` (his no to the browser, no error) or `failed`.
  On `failed` home keeps the offer, unasked, with `you.failed` in its label's
  place (same `h-10` row, still the button; a failed answer goes ahead of it);
  Settings says it under the switch, which stays off.
- **"Something's on"** (`room/live.ts`): the first dad picking up the call
  (nobody → somebody) and a dad sitting down at the table (`seated`) push to
  that same subscription, everybody but him, then that kind is quiet for 30
  minutes, stamped in the DO's `meta` before the first await.

## Small things that turned out to matter

- New lines follow him down only if he was at the bottom (`counted` is a ref).
  **Sending takes him to the bottom from wherever he was** (`seen.sent()`,
  instant, pins) so his own line lands in sight.
- "New since you were here" is ONE divider (`toRows` with `since`), never at
  the very top; its boundary is settled against the room's mark when the
  room next speaks, so it means since he was here on ANY of his devices. His
  own line is never the boundary (`Since.me`): it would land him on the
  divider and unpin him.
- The tab title carries the unseen count.
- **One way down, two looks** (`to-bottom`, `jumpLook` in `jump.ts`): not
  pinned with something unseen, the primary "N new" pill; more than a screen
  above the bottom with nothing unseen, a bare 44px arrow named "Newest".
  Within a screen, nothing. `farUp` is read in `onScroll`, the rows'
  `stick` and `keepBottom` — no observer of its own. On the way down a scroll
  that went DOWN changes nothing (`descending`); one that went up is his
  thumb. Reduced motion jumps.
- **Links are split, never substituted** (`linkify.ts`, http(s) only);
  `shortLink` never cuts the host; links are underlined.
- **"@Sam" is Sam** (`shared/mentions.ts`, pure): nothing stored, nothing on
  the wire; the name after an "@" is matched against the room's members
  (longest name first, case-insensitive, at word boundaries) by whoever reads
  the line, and drawn in his colour (`.mention`). The composer offers the
  dads under an "@" (`tag-picks`: tap, Enter or Tab; Escape dismisses for
  that "@"); not himself, not the departed. **The man named is pushed**
  (`tellTheNamed` in `room/lines.ts`): the line under the sender's name, to
  the reminder subscription, only when he has no socket open. Pinned by
  `test/mentions-push.test.ts`, which hands the object a VAPID pair, stubs
  `fetch` and decrypts what the phone would get — no seam in the code.
- **A link gets a card** (`LinkCard.tsx`, `GET /api/unfurl?url=`): the page's
  own tags (og, twitter, `<title>`; a YouTube video through oEmbed), read in
  `shared/unfurl.ts`, fetched by the WORKER, never the phone, and cached a
  week in `link_previews` (global, not a room's; "nothing there" a day).
  Only an address in one of the room's lines (404 otherwise); the picture is
  proxied by `/api/unfurl/image?key=` (raster types only, 5 MB). First link
  only, typed lines only; no title, no card. Nothing is stored on the line.
- A photo in the list is capped at 16rem tall, 20rem wide.
- The screen stays awake on a call (`useWakeLock`, retaken on return).
- Speaking is worked out locally (`speaking.ts`), merged into `peers` late.

## Media

- **A voice note is the composer's point**: with nothing typed it offers the
  mic, otherwise Send, never both. `recorder.ts`: two minutes, under half a
  second discarded, track always stopped; container list tried in order. No
  caption, no confirmation. **One whose upload failed is kept** (`unsent` in
  `Composer`) in the pending row: Send tries again, with what he typed as its
  caption, and the X discards it. It waits behind a photo or an edit, never
  lost to either and never sent with them. No retry by itself, gone on a reload.
- **Hold the mic to talk, lift to send, slide left to throw it away**
  (`holdToTalk.ts`: `HOLD_MS` 150, `CANCEL_PX` 80, `--slide` on the row, a
  buzz at the start and at the line). **A tap or Enter is the hands-free
  row** (cancel and Send), started by the CLICK, never the lift. The mic is
  the SAME keyed button through the hold (pointer capture; one that unmounts
  takes the lift with it). A `pointercancel` mid-hold keeps the recording,
  hands-free. Recording starts from the hold's timer, never on pointerdown.
  A stop or cancel while the microphone is still being asked for puts it
  back down when it answers.
- **A voice note has a speed** (1×, 1.5×, 2×; `voiceRate.ts`,
  `dads.voice.rate`, per device): every player on the screen follows.
  `voice-clock` is the time alone.
- **A clip in the line is its first frame and a play button** (`clip`,
  `Clip` in `Attachment.tsx`), held like a photo; a tap plays it full
  screen in the phone's player. Never the browser's controls in the line: a
  phone keeps the lift and the menu opened under every tap on play. The
  source carries `#t=0.001` (Safari's first frame); capped like a photo.
  **A clip goes up with its shape** (`prepare()` reads it from a detached
  `<video>`, two seconds at most, null on any failure) and its tile is sized
  from it by `clipBox.ts` before the metadata loads (attributes alone do not
  hold a video), with only the newest pick landing (`pickSeq`).
- **A voice note or a clip that did not load is played again by its own play
  button** (`PlayFailed`, `line.play_failed`): once `el.error` is set, `play()`
  refuses until `el.load()`, so a press does both, in the click. The sentence
  shows only for one he pressed, never for a metadata load nobody asked about,
  a pause or a `NotAllowedError`. A clip comes off the whole screen and gives
  its tile back. No retry by itself, no `oops`.
- Inline allowlist includes audio and `video/mp4|webm|quicktime`. **HEIC is
  deliberately not.** **`image/svg+xml` is never inline**; anything off the
  list is `octet-stream`, `nosniff`, `attachment`. Do not widen it.
- Cap 50 MB.
- **`GET /api/media` answers one byte range** (`shared/byteRange.ts`) with a
  206, or a 416 past the end; a range it does not read, or a stale `If-Range`,
  gets the whole file. Safari expects it for clips and voice notes.
- **The album** (`Album.tsx`, Menu row `menu-album`) is the shelf as a grid from
  `GET /api/media-list`, pictures only, kept ones pinned; a tap opens the same
  `Viewer`. It has no controls: keeping is done where the picture is. One that did
  not load says so, with "Try again" (`useCalendar`, `LoadFailed`).
- `getUserMedia` asks for echo cancellation, noise suppression, gain by name.
- **A photograph opens IN the app** (`Viewer.tsx`, Radix Dialog), holding the
  conversation's photos from `room.messages`. Save tries the share sheet
  first; `AbortError` is not a failure. **An answer that is not ok is never
  saved or shared** (`view.failed`, not an oops). Black ground, `contain`.
  Video and voice are not in the viewer.
- **The viewer has a phone's gestures** (`viewerGestures.ts`, pure; the stage
  is `touch-action: none`): ten pixels decide the axis; sideways slides to the
  next or the one before (a third of the width or a flick, rubber band at the
  ends; the neighbours are on the track either side, keyed on the picture so
  the one that slid in is the same element); down past 100px or a flick
  closes (`onClose`), up is resistance. Two fingers zoom 1×–4× about their
  midpoint, a double tap 2.5× where it lands; zoomed, one finger pans inside
  the bounds and the swipes are off. Painted by hand (`translate`/`scale`,
  never `transform`, never state per pixel); every spring is a CSS
  transition, never a JS timer, so reduced motion covers it. The slide ends
  on `transitionend`; the reset is a LAYOUT effect on `at`. A mouse keeps the
  buttons and arrows (a double click zooms, a drag pans a zoomed one). The
  header and foot sit outside the stage, above it.
- **A man may only attach what he uploaded, and a picture belongs to ONE
  line** (sender compared on the way in).
- **Two shelves**: forty pictures, thirty voice notes (ten until 2026-10-29), partitioned by stored
  content type; the oldest of that kind goes, blob and record.
- **A photograph can be kept** (`media.kept`, exempt from pruner and count,
  `KEPT_PER_GROUP` 100 → 409). Any dad may keep any picture. **Not
  optimistic**; the pin appears on the `kept` frame. Letting go puts it back
  on the shelf as the oldest. "Stays" is not "Save".
- Images shrink in the browser (1600, JPEG 0.82), falling back to the
  original on any failure.
- **R2 objects are never public**; served behind the session, scoped to the
  group. A failed record write deletes its blob. Attachments are hydrated from
  D1, never stored in the tail.

## Public facing

- `public/icon.svg` is the artwork; `npm run icons` renders the rest (with
  Playwright's chromium), committed.
- Manifest, `robots.txt` and `noindex` meta.
- **Security headers live in `public/_headers`**, because the assets binding
  answers before the Worker for everything but `/api`, `/ws`, `/i`. Pinned by
  an e2e.
- **A scanner's probe is a plain 404** (`isProbe`, `shared/probes.ts`), checked
  first in the Worker, which sets its own headers. Each shape needs its rule in
  `run_worker_first` too (`*` there is `.*`, case-sensitive); `test/probes.test.ts`
  holds the two lists together and keeps every file in `public/` out of it.
- `theme-color` is the real `--bg`; `theme.ts` keeps an explicit choice in
  step.
- The door carries the language toggle (`LangToggle compact`).
- **The door offers an example of a room** (`door-example`, `Example.tsx`, lazy):
  four invented dads, a night and four lines, all text in the page. There is NO
  demo room — nothing is fetched and no real room's name or line is ever shown
  to a stranger (an e2e pins that opening it makes no `/api` call). The dads'
  names are constants, not dictionary strings.
- An `.ics` `SUMMARY` goes through `icsText`: anybody names a room.

## From the home screen

- **The first paint is `index.html`'s `#shell`** (the splash's opening, styled
  in `tokens.css` on tokens). `App` drops it (`shell.ts`) in a LAYOUT effect
  once the session is known; the splash skips its face's pop when it takes
  over. It catches no pointer, so only `home.spec`'s shell test would notice
  one that never left.
- **A home-screen app is woken, not loaded**: `useFreshBuild` compares
  `bundleOf` on return (at most once a minute, never while he is busy, never
  on a cold load). Covered by `e2e/fresh.spec.ts`.
- **The unreachable screen always has a way out** (`retry` in `useSession`): a
  button, and one ask per `online` event. No polling, never back to "…" while
  it asks, and only the first failure is reported. **An ask unanswered after ten
  seconds shows it too** (`ANSWER_MS`, per ask, never counted while a `#link=`
  is being claimed): nothing is aborted, the first answer to arrive wins however
  late, and a slow one is not reported.
- **`main.room` is `var(--app-h, 100dvh)`** kept at the visual viewport by
  `useVisualViewport`; Android gets `interactive-widget=resizes-content`. Do
  not go back to a bare `100dvh`.
- **The phone's back button closes what is open, never the app**
  (`useBackCloses`, pure half `backStack.ts`): every `Sheet` and the viewer
  push ONE history entry stamped `{ dadsLayers: n }`; a popstate closes every
  layer above its depth, and closing any other way travels back over its own
  entry. Nothing is a route: the URL never changes and home is still a view.
  A new full-screen layer calls the hook; a popover or menu does not.
  **`history.go` is asynchronous**: a layer opened while a traversal of ours
  is in flight gets its entry when the landing arrives (`entered`), never on
  top of it. An e2e opens a sheet the instant another closed. **Not on an
  iPhone** (`isIOS()`, `backless`): no back button there, and entries gave
  Safari an edge swipe that slid the screen like a web page and ate the
  swipe-to-reply.
- **Text fields are 16px** (`text-base`), or iOS zooms.
- **Send keeps the keyboard** (`onMouseDown` preventDefault, refocus).
- **The composer's field is a `<textarea>` that grows to five lines**
  (`MAX_LINES`), measured from `scrollHeight` on every change, never
  `field-sizing` (Safari). **Enter sends** (`requestSubmit()`, so `onSubmit`
  stays the one way out), Shift+Enter is a new line, an IME's Enter is not a
  send, and with the tag picks open Enter/Tab/Escape keep their meaning.
  `.composer` is `align-items: end`. `.line .body` is `pre-wrap`; a quote and
  a link card inside it are `normal`.
- **The draft is his, per room, on this phone** (`drafts.ts`,
  `dads.draft.<group>`): written 300ms after he stops, at once ('') on send,
  flushed on unmount. **An edit borrows the field and never writes the
  draft**; when it ends the draft comes back, not an empty field. **The caret
  starts at the END of a restored draft** (from 0, a draft starting "@" opened
  the names and Enter tagged instead of sending).
- **The tag picker's field stays a textbox**: `aria-autocomplete`,
  `aria-controls`, `aria-activedescendant` (`tag-pick-<member>`) while the
  picks show, **never `aria-expanded`**. axe scans it (`tagging a dad`).
- **The composer wears the focus ring for its field**
  (`.composer:has(#say:focus-visible)`) only under `pointer: fine`: a text
  field matches `:focus-visible` on a tap too.
- `overscroll-behavior: none` on html/body, `contain` on the list and sheets,
  `touch-action: manipulation`; pinch zoom left alone.
- A thumb is 44px; `prod/screens.spec.ts` refuses under 28px.
- `e2e/a11y.spec.ts` runs axe over every scene in both themes.

## The talk column is flex, not grid rows

- `.col-talk` is a flex column and `.lines` takes `flex: 1`; nothing in it may
  depend on how many children exist.

## CI

- `ci.yml`: format, lint, typecheck, contrast, unit, build on every push; no
  browser.
- **Run `npm run check` before pushing to main, and always after a dependency
  bump**: the `ci` job's steps, in its order. The two lists change together.
- `e2e.yml`: after CI on main, nightly, on demand.
- **Every green push to main deploys** (`migrate:remote`, `deploy`, then a
  check the live door names the new bundle), switched by `DEPLOY_ENABLED`.
  A migration goes live on merge; one that needs a hand (backfill, rename)
  means setting `DEPLOY_ENABLED` false first.

## The room on a phone

- **The header is structurally incapable of overflowing**: `min-width: 0` on
  the left, `flex-shrink: 0` on the actions, `main.room` `width: 100%` with
  `overflow-x: clip`. Icons below 48rem in every language — do not trust a
  breakpoint with this.
- **iOS 26 fades the top ~80pt of an installed app and nothing in the page
  turns it off** (dropping `viewport-fit=cover` and a `default` status bar style were
  tried and changed nothing; the first also broke the small-phone fit). So the top of every full-screen surface is pushed
  below it by `--scrim` (tokens.css: 70% of the top safe area, so it is
  nothing wherever there is no inset — no detection to get wrong): `main.room`,
  `Sheet`, the door, the viewer. A new full-screen surface that pays back
  `env(safe-area-inset-top)` adds it too. The system keeps the page clear of the clock and the home
  indicator; `env(safe-area-inset-*)` padding stays for browsers that report one.
- **`main.room` is `position: fixed`** (`--app-top` follows the visual
  viewport). iOS 26 softens the page's OWN content in the top band of a
  home-screen app, but not a fixed layer: a sheet's title was sharp on the same
  screen as the room's soft one. The status-bar-style tag is `default` (left out, the bar
  was sampled from the fixed layer and went light blue): an opaque system bar,
  the top inset 0, `--scrim` nothing; the build label in Settings
  shows both numbers.
- **No fixed or sticky layer with a colour of its own may sit at a screen
  edge while the page loads.** Safari 26 tints its bars from a fixed element
  there (`theme-color` is ignored), reads it at load, and keeps it: `#shell`,
  accent and fixed, made the bars light blue on every reload. `#shell` is
  `position: absolute`; the room is fixed but painted `--bg`.
- A message on a phone is two rows; a run drops the repeated name and clock.

## Proving it in production

- `npm run prove` runs `prod/` against the live site, not in CI. **It has a
  room of its own**, "The Prove Room" (`prove-room`); its word is `PROD_CODE`
  in `.dev.vars` beside `OPS_SECRET` (`prod/devvars.ts`) and nowhere else. Lost
  `.dev.vars` → `npm run group:create -- --slug prove-room --rotate --remote`.
  **The room's name must never start with `prove-`.**
- It proves the deployment. It reads the group's switches from `/api/me` and
  skips what is off. It never moves the night.
- **Cleanup must reach the DO's tail too** (`POST /api/ops/forget`, LIKE
  pattern, ≥4 chars, gated on `OPS_SECRET`, 404 otherwise).
- Every invented dad is `prove-<what>-<run>`; everything said goes through
  `note()` with the same marker.
- In `screens.spec`, `aria-hidden` subtrees and out-of-flow overflow are not
  faults.

## Test layout

- **A line's text runs into its clock**: zero-pad numbered lines; beware any
  needle ending in a digit.
- Two browsers: Chromium for everything, `webkit-iphone` only for
  `e2e/safari.spec.ts` in its own room. No codec questions on WebKit.
- **An e2e that tries a wrong word spends the suite's one bucket.** Every
  context without a `CF-Connecting-IP` is the address `local`, ten failures lock
  it for ten minutes, and a spec that deliberately fails a join can make the
  specs after it unable to come in at all (429). Give that attempt an address
  of its own (`setExtraHTTPHeaders`), as `openRoom` does. **A pairing ask
  counts too** (`pairedDevice` in `prefs.spec` asks from `10.9.8.n`).
- **A NEW file under `src/worker/` is not audited locally** until `test/sql-audit.test.ts`
  changes: its `import.meta.glob` is expanded once and the transform is cached, so
  the file list goes stale (edits to a file that was already there ARE seen). CI is
  a clean checkout and sees everything, which is how a new route's unscoped
  `members` read passed here and failed there. After adding a Worker file, touch
  the test (add and remove a blank line) before trusting a green local run.
- **A fixed `settle()` before an assertion is a race.** Use `until`
  (`test/helpers.ts`), counted in tries. Prove a negative with a sentinel
  frame. `enter()` waits for `hello`. `tick()` spins forever where `Date` is
  faked.
- **A wait for a response names its own request** (`waitForResponse`): the
  room's older lines ask too.
- vitest storage is per FILE: `resetTables()` in `beforeEach`.
- e2e `global-setup.ts` recreates one group per spec file (and clears
  `join_attempts`); tests sharing a group are `serial`. A spec that needs a
  creator opens its own room from its own `CF-Connecting-IP`.
- DO alarm tests fake only `Date`, and **alarms must be armed at real-future
  instants** (`upcomingNight()`); a waiting helper never reinstalls fake
  timers.
- **Pure logic lives outside components** so the worker pool can import it
  (listed in `tsconfig.worker.json`); take browser globals as typed accessors.
- Anything that shells out goes through `scripts/run.ts`.
