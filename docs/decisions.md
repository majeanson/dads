# dads — decisions, and how they were arrived at

This is CLAUDE.md as it stood on 2026-09-29, before it was cut down to the
rules. Nothing here is out of date by being here: it is the reasoning, the
dates, and the stories of what broke, kept under the same headings the rules
use. When a rule in CLAUDE.md looks arbitrary, the answer is in the section
of the same name below. New reasoning goes here; CLAUDE.md gets the rule.

---

Read [PLAN.md](../PLAN.md) first. It holds the locked decisions and the milestone
list; do not relitigate a decision recorded there without asking.

## Rules

- **This repo only.** `~/Documents/WebApp` is a separate parent repo. Never
  commit or push anything outside `dads/`.
- **DO for live, D1 for durable.** Presence, chat fan-out, typing and relayed
  table events live in `RoomDO`. Anything that must survive an eviction —
  check-ins, commitments, prompts, message archive — goes to D1. If you find
  yourself persisting long-lived records in DO storage, that is the wrong side.
- **Multi-group from day one.** Every query is keyed by `group_id`. v1 shows one
  group; adding a second must never require a migration.
- **Tests run against the real schema.** `vitest.config.ts` reads
  `migrations/` and applies it to the faked D1. A migration that does not apply
  fails the suite.
- **Playwright matches accessible names by substring.** `getByRole('button',
{ name: 'Room' })` also matches a prompt ending "...with no phone in the
  room?". Scope to a landmark and pass `exact: true` for short names.
- **A control needs a real bounding box.** A visually-hidden radio styled
  `width:0;height:0` has no hit area of its own and is invisible to anything
  driving the page. Fill the label with `position:absolute;inset:0;opacity:0`
  instead.
- **A fresh browser context is a fresh dad.** e2e identity lives in a cookie
  plus localStorage, so `browser.newContext()` creates a new member even with
  the same name. Give each test its own names.
- **Behavioural e2e only.** Playwright asserts what a dad can do, not what a
  pixel looks like. The design pass is M7; until then, no UI-detail assertions.
- **Never leave a dev server orphaned.** On Windows, killing the shell does not
  kill child node processes. Let `npm run e2e` finish or stop it explicitly.
  `reuseExistingServer` is off on purpose — do not turn it on, and do not add a
  script that kills whatever holds the port.
- **No life-as-code here.** This repo is a plain repo by decision.

## Secrets and environment

`SESSION_SECRET` signs the identity cookie and hashes device tokens.
`wrangler secret put SESSION_SECRET` in production, `.dev.vars` locally.
`sessionSecret()` throws rather than falling back to the dev value in
production.

"Production" is `ENVIRONMENT = "production"` in `wrangler.toml`, never the
hostname. `wrangler dev` reads that same file, so `npm run dev` and the e2e
webServer pass `--var ENVIRONMENT:development`. If a local run 500s with
"SESSION_SECRET is not set", that override is missing — do not fix it by
weakening `sessionSecret()`.

## Identity model

- One invite code per group, PBKDF2-hashed with a per-group salt. Codes are
  normalized (case, whitespace) before hashing; never compare them raw.
- The signed cookie names `{groupId, memberId}`. A device token in
  localStorage, HMAC-hashed in `members.device_token_hash`, lets a returning
  browser rejoin as the same member if the cookie is gone.
- Failed joins are throttled per IP in `join_attempts` (10 per 10 minutes).
  A success clears the bucket. Only the IP's HMAC is stored.
  **Changed 2026-09-30**, from a security read of the public repo: once
  anybody could open a room, "a success clears the bucket" meant nine
  guesses at the dads' word, one correct join to a room of his own, and nine
  more, for ever. And `code_taken` at opening a room (and at changing a
  room's word, which any creator can do) answered "is this some room's
  word?" after one indexed lookup, throttled by nothing — a free oracle for
  the door. Now nothing clears the bucket (it runs out with its window), and
  every word tried at those two routes counts against the same bucket,
  checked before the lookup; changing a word counts even when it is free,
  because that route has no other limit. The same read found: writes and the
  socket took any Origin, and SameSite=Lax sends the cookie from every
  `*.marcportal.com` (jaffre among them) — now a foreign Origin is 403; the
  Worker only SET `X-Dads-Face`/`-Night` when the session had one, so a
  client's own passed through and could arm a night — now every `X-Dads-*`
  is deleted first; the first table code was the bare slug, findable from
  any invite preview — now it carries the same random suffix a new table
  does; and a room name with a line break became extra lines in the `.ics`.
  The e2e workflow's `branches: [main]` on `workflow_run` matched a fork's
  branch named main; it now also wants a push to this repository, and both
  workflows run with `contents: read`.
- `scripts/create-group.ts` is the only way a group comes to exist, and
  `--rotate` is how a code changes. Rotating UPDATEs the hash and salt in
  place: the members, the archive and the board are the group's history and
  must not be collateral damage from changing a passphrase.
- **An invite link carries its own secret, never the code.** The code is stored
  only as a PBKDF2 hash, so the app cannot put it in a link — it does not know
  it. `POST /api/invite` mints 256 random bits, HMAC'd at rest like a device
  token, good for a week and for as many dads as it is sent to. Joining with
  `{ invite }` skips the code field entirely and fails into the same message a
  wrong code gets. The token is stripped from the address bar before the join
  screen paints: it is a credential, not a route.
- **An invite link unfurls** (2026-09-25). A chat app's crawler runs no
  script, so the SPA shell said "dads" and nothing else at the one moment a
  friend decides whether to tap. `/i/*` is `run_worker_first` now:
  `routes/preview.ts` fetches the same `index.html` from the assets binding
  and swaps the shell's own preview tags (a crawler reads the FIRST
  og:title, and the live check found "dads" ahead of the room's name) for
  Open Graph tags with the room's name, its night if one is still to
  come (in both languages) and `public/og.png` — the icon script renders it
  from `icon.svg`'s own shapes. It gives away what the link already does, and
  nothing more: no member's name, no line. An expired or invented token gets
  the plain preview, so a guess learns nothing. The name is whatever the
  opener typed and lands in an attribute: `escape()` and a test for a name
  that tries to be markup. `no-store` and `no-referrer`, because the token
  is in the URL, and it sets the two `_headers` headers itself — the assets
  binding does not add them to a response the Worker hands back. The share
  sheet sends a line with the link (`inv.share_text`).
  **An invite speaks the language it was sent in** (migration 0023,
  `invites.lang`): the sheet mints with his language, and again if he
  switches with it open. The preview is then in that language only, with
  `og-fr.png` for French, and the page is marked `data-invite-lang` so a
  friend on a phone that never chose lands on the door in the sender's
  language — and keeps it, because `preferredLang` saves it the moment it is
  used; the hint is on that one page and the next load would otherwise go
  back to the phone. Links minted before 0023 carry NULL and keep the
  bilingual line. A saved choice on the device always wins.
- **A dead invite link says so and gives back the word field** (2026-12-02).
  Links last a week and changing the word kills them, so a dad does follow
  one that no longer works. The door used to answer "That word doesn't open
  anything" to a man who had typed no word and had no field to type one into;
  the only way out was a reload he did not know about. The server still
  answers a dead link exactly as it answers a wrong word (`bad_code`), so
  nothing leaks about whether a token ever existed. Only the client, which
  knows it sent a link, words it as a link (`join.link_dead`), drops the
  token and becomes the ordinary door: the word field, "open a room" and, in
  the installed app, the pairing nudge come back. His name stays typed.
- **A link that could not be made was a dead end** (fixed 2026-12-27). The
  invite and "Use on another device" both make their link as they open, and one
  dropped request left "Try again" as a sentence with nothing to press. The
  second also took away the form for a new device's code, which needs no link.
  Both ask again in place now, from one hook (`useMinted`): only the newest
  attempt counts, a second press while one is out does nothing, and the focus
  goes to the link when it comes, unless he has moved on to the code field.
- **The pairing code took the blame for everything** (fixed 2026-12-30). A
  dropped connection, a 500 and a full bucket all said "No device is asking
  with that code", so a man with the right code went looking for a typo. On the
  new device one 500 while it waited said the code had run out, and so did a
  failed `/api/me` right after the yes: the next tick polled a code already
  spent, got its 404, and told a device that was in that it was not. The new
  device now remembers it was let in and asks only for the session. It also
  polls one at a time: a slow yes with a second poll behind it is the same 404.

## The room (M2)

- `/ws` takes the group from the **cookie**, never the URL. The Worker
  resolves the session, strips the cookie, and forwards identity in
  `X-Dads-*` headers that the DO trusts because only the Worker can reach it.
  The DO is keyed on `group.id`, so renaming a group does not move its room.
- The DO keeps a capped `tail` (500 rows) in its own SQLite for backfill, and
  writes every line to D1 `messages` as the uncapped archive. Fan-out happens
  **before** the archive write — a dad never waits on D1 to see his own line.
- Clients reconnect with `?after=<last seq>&rev=<last change>` and get only
  what they missed. `seq` is the DO's autoincrement and is the dedupe key on
  the client.
- **A line changing is not a new line, so it has its own count** (`changes`
  in the DO, 2026-09-24). An edit, a mark, a line taken back, a picture kept
  or pruned — none moves a line's seq, so a backfill by seq never mentions
  them, and a phone that resumed after a dead spot kept the old words, the
  old marks, a photo taken back. Every such change is a row with a `rev`, the
  frame that announces it carries the `rev`, and a resume gets everything
  after its own as what each line IS now (`hello.gone`, `.changed`, `.media`)
  — however long ago it left. It replaced two patches with a day's window
  each (`retracted`, then `hello.edited`); a code review caught that a
  home-screen app sleeps for days, and that marks and keeps had the same gap.
  Thirty days and 5000 rows are kept; a `rev` older than that, missing, or
  ahead of the room gets `fresh: true` and a whole backfill to REPLACE with,
  because past what it remembers the room does not guess. Pruned photos are
  a change too (`unshelved`): only the uploader used to hear about them.
- Leaving is on a 15s grace timer backed by one alarm (`leaving` table), so a
  phone switching wifi→LTE does not print "left"/"came in". Returning inside
  the window cancels the row _and_ reschedules the alarm.
- Ping/pong is `setWebSocketAutoResponse`, which never wakes a hibernating
  object. Do not replace it with a handled message.
- **A line is delivered when it comes BACK, not when `ws.send` did not throw.**
  The socket a phone leaves behind in a dead spot stays readyState OPEN and
  swallows everything; nothing closes and nothing throws. So every chat frame
  carries a `cid` the browser chose, the room echoes it on the broadcast, and
  the sender holds the line in an outbox until it sees its own id. Unanswered
  after 8s, the client closes its own socket so the reconnect can re-send.
- **The room answers a repeat of a cid with the line it already became**
  (2026-09-25; 5 minutes of memory, in the object rather than the tail — a
  re-send only ever happens seconds after the first try). It used to DROP
  the repeat in silence, which posted nothing twice but left the phone
  holding a line already on its screen: the echo is what the dead socket
  cost it, and without one the outbox closed a perfectly good socket every
  eight seconds to try again, three times over. `postedCids` keeps the id
  the cid became and `echo()` sends that socket the `msg` frame the first
  try did not deliver; a line since taken back gets `error` `gone`, named,
  so the outbox lets go. Every `IN (…)` the object builds goes through
  `chunks()`: D1 takes about a hundred bound parameters, the local one
  enforces it too, and the two in the resume path that did not chunk threw
  while building the hello — the same reconnect-for-ever the backfill had
  already learned about once.
- Three things stop the outbox growing for ever: 20 lines held, 3 tries each,
  and an `error` frame drops the line it NAMES — a body the room refuses
  would otherwise be re-sent all evening.
- **A refusal names the line it is about.** `error` carries the sender's
  `cid` back when the refused frame had one, and the outbox drops that line
  and no other. It used to drop the oldest one in flight, which was only ever
  a guess dressed as a rule: everything a dad can send is refused with the
  same handful of codes, so a refused EDIT — or a prompt answer with no
  question behind it — quietly threw away a chat line that was perfectly good
  and would have gone through on the next try. A refusal with no name on it
  now leaves the outbox alone.
- **A line can be taken back, and then it is gone.** `{ t: 'retract', id }` in,
  `{ t: 'gone', id }` out. Only your own and only what you TYPED — `chat` and
  `prompt`; the room's own lines are facts about the evening and nobody's to
  edit. The archive is the authority on who said what, because the tail holds
  five hundred lines and the photograph a man regrets may be older; the tail is
  consulted too, so a line whose archive write failed is still his to withdraw.
  **The attached media goes with it**, blob and record — a photo that outlived
  its line is the whole reason anyone wants this. No time limit, for the same
  reason. Refusal is silent.
- **A socket that resumes without reloading is told what was taken back**
  through the change log (`hello.gone`; see `changes` above). A reload needs
  none of it: the line is out of the tail, so a fresh backfill cannot
  mention it.
- **Taking it back is not optimistic.** The line stays on his own screen until
  the room says it is gone. For this one feature, a local vanish that failed on
  the wire would be the worst possible lie.
- **A mark is one tap, from six that learn, and "+" has the rest**
  (2026-09-23, which widens the old "five fixed, no picker"). The allowlist
  is `MARKS` (protocol.ts) — the composer's thirty-two — checked in
  `parseClientFrame` before the string ever reaches a column: this ends up on
  everyone's screen and there is no reason for it to be free text. The row
  shows SIX: the defaults (`REACTIONS`, now with 😎) until he uses others,
  then `favourites.ts` lets what he uses most and lately push a default out
  FROM THE END, counts fading by half a week. Per device, like the theme —
  it is about his hands. The defaults keep their order, because a row that
  reshuffled on every tap is a row a thumb never learns. Rows live in D1 (migration 0014), never
  in the tail, and are hydrated on backfill beside the attachments. The
  primary key is the whole row, so pressing the same one twice takes it off.
  `message_id` cascades, so a line taken back takes its marks with it — the
  retract path relies on that rather than doing it by hand.
- **Marks render only when there are some.** Adding one is in the long-press
  menu, so a line nobody marked carries no control and the room at rest looks
  exactly as it did before this existed. The count is of dads, not a badge;
  who they are is in the title and the accessible name.
- **A mark is optimistic and taking a line back is not**, which is the same
  rule twice: a mark that fails costs nothing and the next frame corrects it,
  where a retraction that vanished locally and survived on the wire would be
  the worst possible lie.
- **The menu is capped by `--radix-popper-available-width`, never a fixed
  width.** It is anchored at the point he pressed, so near the right-hand edge
  of a 430px phone there is about 200px — and a fixed 240px put the fifth mark
  off the screen where nobody could reach it. Capped by the variable Radix
  publishes for exactly this, and the marks wrap rather than shrink. Pinned by
  an e2e that presses the far edge of a line and checks all six and the "+".
- **The ordinary chat things** (2026-09-16), each the plain version and no
  more: an emoji button in the composer (thirty-two, no search, inserted at
  the caret, offered only where there is a mouse — a phone's keyboard is its
  own picker and a fourth control on the row is three); a mark without the
  long press (a small button at the end of the line under a pointer, and a
  double click on the words is a thumb where there is a mouse); Reply on any
  line a dad typed; Edit on his own. `MarkRow` in `Marks.tsx` is the one row
  of six and a "+", shared by the long-press menu, the quick button and the
  tap row.
- **On a phone, one tap on a line opens the six under it** (2026-09-22).
  The long press was the only way in and nobody finds a long press; the
  double tap gave a thumb and nothing else. Where the pointer is coarse, a tap
  on the words (not a link, a photo, a control, or while words are selected)
  opens `tap-marks` under the line, 44px each, and a tap on one is the choice.
  The double tap is retired on a phone — the first tap of it would open the
  row — and stays as a double CLICK for a mouse, where a single click is a man
  selecting text. A mark vibrates (`buzz.ts`) where Android lets it.
  **The row scrolls itself into sight** (2026-09-24, `inView` in `Lines`):
  the last line is the one a man at the bottom answers, and its row opened
  under the fold, "+" further still. It scrolls the LIST (never
  `scrollIntoView`, which moves the page under an iOS keyboard too), in one
  step (a smooth scroll passed through positions the list read as "he
  scrolled up", and the next line did not follow him down), and only when it
  opens or "+" changes what is in it — a resize is also the keyboard or the
  phone turning. The e2e fills the list first — with a short list the row
  was 4px under and the rise animation hid it — and then has a line arrive.
- **A reply carries a SNAPSHOT, not a reference** (migration 0017,
  `messages.reply` and `tail.reply` as JSON `{id, name, body}`). The original
  may scroll out of the backfill, be taken back or be changed afterwards, and
  the quote should still say what he was answering. The room resolves the id
  — tail first, then the archive joined to `members` for the name — cuts the
  words to `REPLY_QUOTE_LENGTH`, quotes only what a dad typed, and posts the
  line WITHOUT a quote when the id is nothing: his words are the thing and
  the quote is the context. A quote goes nowhere on a tap, for the same
  reason a search result does.
- **A quote is a card in its dad's colour** (2026-09-25, `Quote` in
  `Lines.tsx`): a bar and his name in the colour his face is ringed in,
  over the cut-down line, on the soft ground where the audit already holds
  the six colours as text. It was a hairline and a grey name and read as a
  footnote. The snapshot has a name and no id, so the colour is found by
  name (`useMemberNamed`); a name nobody goes by any more is in ink. The
  composer's reply strip is the same card, so he sees above his words what
  everybody will. The composer itself is one rounded bar with round
  buttons, and the header's call and menu are quiet round icons.
- **A continued line's clock is hidden by the stylesheet, not fought by a
  utility.** Its element carried Tailwind's `flex`, which beat the phone
  layout's `display: none` — so on a narrow screen the clock sat invisible
  over the end of his words and showed through them under a pointer.
  `display: flex` lives in `.line .when` now. The general rule again: a
  layered rule that must win over an element's utility cannot.
- **A quote survives an edit and does NOT survive a retraction.** The snapshot
  exists so it can go on saying what he was answering; the one case where
  surviving is wrong is a line taken BACK, because the words would be on every
  screen again under somebody's answer, and "then it is gone" has to mean
  gone. `unquote()` clears the stored quote in the tail and the archive,
  matched on the id inside the JSON, and every open socket works it out from
  the `gone` frame it already gets — no frame was added for this. The answer
  keeps his own words and loses the context, which is what a retraction costs
  everybody.
- **Editing has retraction's authority and retraction's honesty.** His own,
  only `chat` and `prompt`, checked in the archive first and the tail too;
  never to nothing. Not optimistic: an `edited` frame goes to everyone, the
  editor included, and the composer's field keeps his words until the room
  took them. **"Took them" means the line came BACK changed**, never that
  `ws.send` did not throw — that is the same dead-spot socket the outbox
  exists for, and clearing the field on a send that went nowhere left a man
  looking at the old words with his new ones gone. The edit waits
  `ACK_GRACE_MS` for its own line; unanswered, he keeps what he typed, the
  composer says so, and pressing Send again is the whole retry. `edited_at` is the one fact kept; the words before it are not.
  **A socket that resumes is told about the edits it missed** (`hello.changed`,
  from the change log above) — and an edit of HIS whose `edited` frame died
  with the socket settles there: the line's words on the resume are his new
  ones, so the composer lets go of them rather than telling him eight
  seconds later that they did not land and inviting a second send.
- **Reply and Edit are the composer's state, held in `Room`**, never both at
  once: the line menu sets one and clears the other, the composer shows a
  strip above the field saying which, and Escape or the X clears it.
  **The state is set on select; the focus moves once the menu has closed**
  (`onAway`, from `onCloseAutoFocus` in `LineMenu`, 2026-09-24), in place
  of Radix handing focus back to the line. The focus used to follow a tick
  after select — a race with the menu's focus trap on one side and its
  hand-back after the exit animation on the other, and on a loaded machine
  the caret ended on the line for good (a flaky reply e2e). Deferring the
  whole action with the focus was tried and is wrong: words typed before the
  menu had gone landed in a composer that did not yet know it was editing.
- **On a phone, a long press is the menu and nothing else; a tap is the
  line's one thing** (2026-09-23). Three things fought the menu and are gone:
  the phone's own text selection (the loupe, the handles, a "Copy | Look up"
  bubble) and its "save image" callout — `.lines` is `user-select: none` and
  `-webkit-touch-callout: none` under `pointer: coarse`, and copying the words
  is the menu's Copy; a mouse keeps its selection. The finger LIFTING at the
  end of a long press is a click to the browser, which opened the photo,
  followed the link or opened the marks under the menu: the line swallows the
  click of a press during which a menu opened, or that began while one was
  open (`notATap`) — never "a click soon after", which also ate a quick real
  tap. **The "a menu is open" flag comes down when an open menu unmounts**
  (2026-09-25): Radix only reports a close that happens, and a line taken
  back from under another dad's open menu reported nothing — the flag
  stayed up and every tap on every line was swallowed until another menu
  opened and closed. And **a voice note is the app's own player**
  (`VoiceNote`): the browser's kept every touch to itself, so a long press
  on a voice note never reached the line. **Chrome reports its own
  recording as endless** — a MediaRecorder webm carries no duration, so the
  note had no length and a bar that never filled until it had played once;
  the player seeks past the end once on load, which makes the browser find
  out, and puts it back to nought before anybody hears it. `room.spec.ts` long-presses and taps text, a link, a
  photo, a clip and a voice note with real touch events.
- **The page behind an open line menu is `inert`** (2026-09-25). Radix hides
  it with aria-hidden, but the header, the list and the composer stayed
  focusable, which axe calls serious; `inert` takes them out of both, and a tap
  outside still closes the menu. Inside the menu the marks are
  `menuitemcheckbox` (`MarkRow inMenu`), because a menu holds only menu
  items. `a11y.spec` now walks the line menu, the glasses picker and fitter,
  and home with dates voted on and with a night answered.
- **`LineMenu` is a Radix context menu** — right-click on a laptop and a long
  press on a phone from one primitive, keyboard route included. It wraps only
  chat and prompt lines. The destructive item ARMS on the first select
  (`event.preventDefault()` keeps the menu open) and fires on the second,
  because a long press is a gesture a thumb makes by accident.
- **`sending` must come off in a `finally`.** `upload()` does not always
  return: `fetch` REJECTS on a network failure rather than answering, which is
  the wifi-to-LTE hop this whole app is built around. `sending` disables the
  Send button, the microphone and the file picker alike, so without the
  `finally` a dad was left holding a composer he could not use, with nothing
  on the screen saying why, until he reloaded.
- The composer stays live while the socket is down. Taking the keyboard off a
  man because the network went is the app making its problem his.

## Dad night (M3)

- `src/shared/dadNight.ts` is pure and is the only place instants are computed.
  A slot is `(weekday, "HH:MM", IANA zone)`, never a timestamp, so 21:00 stays
  21:00 across DST. Do not "simplify" it to a stored UTC time.
- **A night either repeats or happens once, and `date` is the whole
  difference** (2026-09-17, migration 0018). `DadNight.date` is a civil date
  in the group's zone — "2026-09-24", never an instant, for exactly the reason
  the weekday is one — and a night that carries one does not repeat. One field
  rather than a `repeats` flag beside a date: a weekly night has no particular
  date and a one-off has exactly one, so there is nothing to keep in step.
  `weekday` is DERIVED from the date on the way in, so the two halves of
  "Thursday the 24th" can never disagree and arm the room for the wrong
  evening. This reverses PLAN.md's "recurring slot": the standing night is
  still the best mechanism and still the default, but a group whose weeks do
  not look the same had no way to arrange one here, so it happened in another
  app and the room found out afterwards.
- **`stillToCome(night, now)` is the test, not `night === null`.** A one-off
  is still in the group's row the morning after it happened; a screen that
  answered "Thursday" the day after Thursday would be the app insisting on a
  night that is over. Nothing is cleared when a one-off passes — `nextStart`
  simply returns null, `occurrenceOf` with it, and the group is a group being
  asked when the next one is. That is also why nothing races: no write, no
  frame, no alarm.
- **The calendar is the poll, and there is no poll table** (`night_votes`).
  A poll is open exactly when there is no night still to come, which the
  group's own row already answers — one less thing that can fall out of step.
  Any dad marks any day on a month he can page forward through; the cell IS
  the control and a tap cycles can → might → can't → nothing said, which is a
  different thing from "can't". Locking a day in writes the night through the
  same `writeNight` the editor uses and deletes every vote: a date is only
  picked once.
- **Marking the calendar says nothing in the room.** Five dads marking a
  fortnight is sixty lines about one decision, which is how a conversation
  becomes a calendar. Nothing about the poll is said at all now — not its
  opening, not the date being locked in (`poll_open` and `night_set` survive
  in `said.ts` only to render old lines; see **The conversation is what a dad
  typed**). Everyone looking at the calendar right now finds out through a
  `poll` frame, which is a nudge to re-read and not the marks themselves.
- **Any dad locks it in, and no rule does it for him.** Same as the night:
  there is no admin over what a group decides together, and a rule that picked
  the leader at some hour would be deciding a tie, or a late vote, on behalf
  of men who are all in the same conversation and can simply say. (The three
  switches are no longer an example of this — since 2026-09-17 they are the
  room creator's. What a room IS and what a group DECIDES are different
  questions, and only the first one has an owner.)
- **An arranged evening is edited AS a date, and can be called off.** The
  weekday dropdown is the right control for a standing night and the wrong one
  for one evening: it cannot say "the 28th", so saving from it turned
  Thursday-the-28th into every-Thursday and the group lost the thing they had
  agreed. The editor shows a date field when the night has a date, and the
  server derives the weekday from it rather than believing two fields that can
  disagree. **"Can't do that night" is the way out**, armed like taking a line
  back because four other men arranged their week around it — and the sheet
  becomes the calendar again in the same breath, because "when is the next
  one" is the question that follows. Without it the group was stuck with a
  date nobody could move until it had been and gone.
- **The night sheet opens on a leaf** (2026-09-25, `NightLeaf` in
  `Night.tsx`): the same tear-off leaf home uses for the days being voted
  on, in the accent — a standing night is its weekday over its hour, an
  arranged one its month over its date — with the sentence beside it.
  **Who is coming is one line per answer**, faces first, where it was one
  run-on sentence strung together with dots (`rsvp-who` still holds the
  "In: Marc" words the specs read). **Each thing to get into carries its
  author's face.**
- **Calling one off is not clearing the night.** One says which evening is
  not happening; the other is a group that has stopped having a standing
  night. They were two room lines (`night_off`, `night_cleared`) until the
  room stopped writing lines; the difference lives on the card and the sheet
  now.
- **A one-off `.ics` gets no RRULE and its own UID.** An RRULE would put a
  standing Thursday in five calendars off the back of one date they agreed to,
  and a repeated UID asks a calendar to REWRITE the event already in it.
- **An RSVP has three answers now** (`in` / `maybe` / `out`), and so does a
  vote. Two were enough for a standing night — it is Thursday, you are coming
  or you are not — but a night being arranged asks the question of a man who
  often genuinely does not know, and pushing that into "can't" loses the date
  for everybody while pushing it into "in" is a promise he did not make.
  `coming` still rides beside `answer` on the wire, and `PUT /api/rsvp` still
  takes `{ coming }`, because `public/sw.js` answers from the lock screen and
  a home-screen app can go days between reloads.
- **Home's three answers are all on the screen from the start.** The old rule
  — both answers until he has given one, because an RSVP is announced by name
  and a man who cannot come must not have to say he can — is kept by different
  means: three answers cannot be a toggle, so they simply all stay and the one
  he gave is filled in. No icons on that row; three controls across a 390px
  card in French has room for the words or the glyphs, not both.
  **Since 2026-09-22 they are ONE control** (`home-answers`): three segments
  and a thumb that slides to the one he gave, so changing his mind is a thing
  he watches happen. "Can't" is filled in ink, not red — not coming is not an
  error — and `audit:contrast` checks that pair. Beside the names of who is
  coming sit their faces (`FaceStack`); his pops in when he answers.
  **The night sheet uses the same control** (`Answers.tsx`, 2026-09-25): its
  three separate buttons wrapped two-and-one on a 390px phone in both
  languages, under a card that had just shown the same question as one row.
  **"Full table" shares the countdown's line only when there is one**: past
  three days there is no countdown, and a row of its own put home past the
  bottom of the 667px phone for exactly the group it is about; it then takes
  the place of "In" before the names — four names already wrap, and a phrase
  in front of them was one more line. The fit suite seats four.
- **Two consecutive RSVP lines from one dad are one change of mind**, and
  `supersedes` in `messageGroups.ts` drops the earlier — which predates
  "maybe" and is why an e2e cannot expect to find "might make it" after he has
  said he is in. Step into the conversation and look before changing it.
- The DO has exactly one alarm, so the `schedule` table multiplexes it
  alongside the leave-grace `leaving` table. `rescheduleAlarm()` always arms
  the earliest across both. Anything new that wants a timer goes in `schedule`.
- **Three timers, one alarm.** `night_remind` fires 24 hours out and pushes
  "Dad night tomorrow. Coming?" to the phones that asked — and says NOTHING in
  the room, because a weekly line saying it is nearly Thursday is furniture.
  `ensureNightScheduled` arms the reminder and the start together; it must not
  early-return on "something is armed" between them.
- **Who is coming is a separate question from when it is**, and it is the one
  that decides turnout. `rsvps` (migration 0012) is keyed on the OCCURRENCE —
  the instant the evening starts, computed by `occurrenceOf` from the group's
  slot and never taken from the client, so two phones cannot disagree about
  which Thursday they mean. One row per dad per evening; the room hears it by
  name; pressing the button you already pressed says nothing.
- **The night sheet is where the week collects what the night is for.**
  `night_items` (migration 0013) is keyed on the same occurrence as an RSVP, so
  a thought had on Tuesday belongs to Thursday and one had at ten past nine
  belongs to the evening happening around it. Any dad adds; only its author can
  take it back, enforced by the `member_id` in the DELETE. No status, no
  ticking off — a list to look at together, not a backlog to work.
- **Adding one is announced WITH the thing itself**, which is the one room line
  that carries its own detail instead of pointing at a sheet: half the value of
  a man writing it down is another man reading it and thinking of his own. The
  line that OPENS the night carries only the count, like the board — the count
  is what makes anyone look.
- **`GET /api/night.ics` is a TZID and an RRULE, not an instant.** 21:00 stays
  21:00 across a DST shift, for the same reason a night is a slot. No VTIMEZONE
  travels with it — every calendar resolves IANA names, and a hand-rolled one
  that drifts is worse than none.
- The night is set from home's card, NOT from Settings. Settings is what a dad
  sets once; the night is what the group keeps deciding, and it belongs beside
  the answer to it.
- **The standing-night form is collapsed behind one row** (`night-standing`),
  in both states and for two different reasons. With a night on the books it
  is a thing a dad occasionally changes. With none the sheet IS the calendar,
  and the form REPLACES it when opened rather than joining it, because a
  weekly slot and a day everyone voted for are two answers to one question.
  That is why the open/closed state lives in `Night` and not in `Change`.
- **`getByLabel` matches by substring, and the calendar is thirty labels
  saying "…day".** "Always the same day" and "Thursday, September 10 — …" both
  answer `getByLabel('Day')`. Every label in the night sheet needs
  `{ exact: true }` now, which is the header rule from M8 arriving somewhere
  new. The poll's time field carries no `aria-label` for the same family of
  reason: its visible label is its name, and a name that does not contain the
  words beside it is a control a voice user cannot ask for.
- `night_start` pushes "the table's open" to the phones that asked — nothing
  in the room — and arms `night_end`. **`night_end` does nothing now**:
  `closeDadNight` has been empty since the room stopped writing lines, and the
  closing summary and `poll_open` went with it. It is still armed, because it
  holds the schedule inside the window, so the next firing arms next week's
  start rather than tonight's again. A group with no night arms nothing — and
  a one-off that has just happened is such a group; the card turns into the
  calendar by itself, because `stillToCome` says so.
- Any dad can set the night — no admin role. `PUT /api/night` writes D1 then
  tells the DO, which re-arms and pushes a `night` frame to open sockets.
- Setting a night mid-evening arms that evening's end, so it means something
  immediately instead of waiting a week.
- **A press in the night sheet that fails says so** (2026-12-23). `act` and the
  repeat switch swallowed every error, so an answer that never saved looked
  like a button that did nothing; a topic was wiped from its field before it
  was sent; and one failed re-read (they run on every answer anybody gives)
  replaced everybody's answers and topics with an empty sheet. The line sits
  under what failed, and the field is emptied only if it still holds what was
  sent, because he can type the next one meanwhile.

## Other nights (events)

- **2026-10-27: the bowling, the barbecue, the game.** A dad asked for a way
  to plan an evening other than the dad talk, and floated a calendar. Asked
  how it should relate to dad night, he picked one-off outings beside it
  rather than dad night as a kind of event; asked where it shows, a calendar
  sheet plus one line on home; asked what a dad can do, RSVP, `.ics` and push.
- **Why two models and not one.** Dad night carries a standing slot, a poll
  for the next one, night items, an occurrence-keyed RSVP, a calendar file with
  an RRULE and three timers. Making it "an event type" would have been a
  rewrite of all of that for something that works, with migrations on a live
  database. An event has none of it: a title, a place, a date, a time, answers.
- **Why `starts_at` is stored at all** when dad night refuses to store an
  instant: dad night's instant is computed on read because it repeats. An
  event happens once, so the list needs something to sort on and the alarm
  needs something to arm. It is derived from day, time and zone on every
  write, and the three are the truth.
- **Why one `event_due` timer.** The `schedule` table is one row per kind,
  and a timer per event would need a key per event. One timer armed at the
  earliest push owed, with the DO asking D1 what is due when it fires, keeps
  the queue as it was and survives an eviction for free (D1 is the truth).
- **A bug this fixed on the way:** `ensureNightScheduled` returned early if
  _any_ row sat in `schedule`. With a second kind of timer in the queue an
  event would have stopped the night arming. It now looks only at its own
  three kinds.
- **Why the home line shares the invite slot.** Home has ~10px spare at
  390×667 and a rule that anything proposed for it displaces the night or the
  door. A pointer in the slot a room of one uses for inviting costs no height;
  `e2e/events.spec.ts` measures that home still does not scroll.
- **Why no RSVP buttons on the push.** `sw.js` answers `rsvp-in`/`rsvp-out` by
  PUTting `/api/rsvp`, which is the NIGHT's. A button on an event would answer
  a different question.
- **A calendar that never loaded sat on "…"** (fixed 2026-12-25). The events
  sheet and the poll swallowed every failed read, which is right when a re-read
  fails (what is on the screen is better than a wrong empty one) and wrong for
  the first, when there is nothing on the screen. The first now says so and has
  a Try again button. Reads are numbered, so a slow one cannot land on top of a
  newer one.

## Prompts (M4)

- The curated 100 live in `migrations/0003_prompt_library.sql` with
  `group_id NULL` (global) and `created_at 0`. **Adding to the library means a
  new migration, never editing that one** — ids are stable and the daily pick
  indexes into an ordered pool.
- The pick is `hash(groupId + day) % poolSize` — deterministic, no coordination.
  It is still written to `prompt_days` and never recomputed, because the pool
  grows when a dad adds a prompt and yesterday's question must not move
  underneath the answers already filed against it.
- The day turns over at the **group's** midnight (`dad_night_tz`), not UTC's.
- An answer is a `messages` row of kind `prompt` carrying `prompt_id`. The DO
  resolves today's prompt itself rather than trusting the client's id.
- The DO's `tail` table gained `prompt_id` via a `PRAGMA table_info` check in
  the constructor. `CREATE TABLE IF NOT EXISTS` does nothing to an existing
  table, so every future DO column needs the same treatment.
- **The questions sheet failed in silence** (fixed 2026-12-24). `fetch` rejects
  on a dropped connection, and the add form had no `finally`: its button stayed
  disabled with nothing said. A failed read of the week's question was stored as
  "no question", so the card was simply gone. A row that says "3 answers" opened
  on an empty list for good, because the failure was kept as an answer. Each now
  says so and has a Try again button. The row asks from the press, not from an
  effect, so a failure cannot set off the next request by itself.

## What the two sheets got wrong

A read of the questions and the week for what a dad meets on first sight
(2026-09-17). Four things, all of them the same mistake in different clothes:
the screen knew something and did not say it.

- **Today's answers are under today's question.** The card said "3 answers."
  and stopped — while a question from March expanded to show its answers. The
  one anybody cares about was the one you had to leave the sheet, walk into
  the conversation and scroll for. They are in `room.messages` already, so
  showing them costs a fetch of nothing.
- **The box under today's question says what it is for.** Answering is behind
  a button, so the only FIELD on that screen was the one that adds a question
  to the group's pool — and an empty box under a question reads as the place
  to answer it. A man's answer became next week's question.
- **The 1–5 says which end is which, on the screen.** Five bare numbers do not
  say whether 1 is a good week or a bad one. The words were there in the
  accessible name only, so a screen reader was told what a sighted dad had to
  guess — backwards, on the most-used control in the app.
- **Today's question is on a card** (2026-09-25), like home's night: an
  opening quote mark in the accent, the question, the answers under it
  with the faces and coloured names of who gave them, and Answer as the
  card's one filled button until he has answered. **The week's 1–5 is one
  segmented control**, like home's three answers, with the two ends'
  words under it (`b.scale` is gone; each segment's accessible name
  still carries its word).
- **The week's note field has a visible label**, like the field under it. A
  placeholder is not a label: it goes the moment he types, it is the first
  thing a low-vision setting drops, and the two fields on one short form were
  following two different rules.

## The board (M5)

- `src/shared/week.ts` is pure ISO-8601 week numbering, computed in the
  **group's** zone. ISO rules are not the obvious ones: weeks start Monday and
  week 1 holds the first Thursday, so early January often belongs to the
  previous year and some years have 53 weeks. Do not replace it with
  "day of year / 7".
- Check-ins and commitments are one per dad per week, upserted on the
  `(group_id, member_id, week)` unique index. Changing a commitment mid-week
  resets its outcome — a new promise has not been kept yet.
- Everything on the board is **group-visible by design**, including your own
  row, which renders in the list as well as in the editor. Nobody is left out —
  a board that only shows the dads who turned up is a board that flatters — but
  the men with nothing down yet share ONE line rather than each getting a row
  of the same three words. **That line is their faces** (2026-09-23), a stack
  that stops at five and says "+n", with every name sr-only. As a list of
  names it grew a name per dad and ran past the bottom of a small phone —
  which the fit suite caught on Linux, where every retry is one more dad.
- `pending` scans back through the shown weeks, not just the one behind, so a
  fortnight away does not lose the question. A dad can only close his own
  commitment — the update is keyed on his member id.
- Writes announce themselves in the room via the DO's `/announce` endpoint.
  The board holds the detail; the room line is what makes anyone look.
- **A failed save used to erase his week in silence** (fixed 2026-12-23). Both
  forms swallowed the error and re-read the board anyway; the new row reset the
  fields, and a re-read that failed too took the whole form off the screen. Now
  the first failure stops the send (check-in, then commitment), says so and
  leaves every field alone. Only a first read that fails shows the failure
  line. The form also remembers a commitment that saved: with a stale board
  kept on screen the next Save would have sent it again, and that resets its
  outcome.

## The table (M6)

- Jaffre is framed cross-origin. A spike proved it works: jaffre sets no
  `X-Frame-Options` and no CSP, has **no cookies at all** (identity is an
  HMAC token in localStorage, the game socket authenticates with `?t=`), and
  `localStorage` survives partitioning. So there is no cookie dependency to
  break.
- The embed URL goes to `/?name=…&from=dads#room/<code>`, **never**
  `/join/<code>`: that route rewrites the URL and drops the query with it.
- `groups.jaffre_room_code` is minted from the slug on first use then read
  back forever. Deriving it every time would mean a renamed group silently
  walks into an empty room.
- **A new table is a new code** (2026-09-22). Jaffre has no reset: a
  finished game stays on the felt, a dad who left keeps his seat and nobody
  can take it, and the only way on is a rematch with four in their seats. A
  room jaffre has never seen starts empty, so `POST /api/table/new` writes
  `freshTableCode` — the slug's prefix and six random hex — over the stored
  code and stirs every open screen (`stir` with `what: 'table'`). Each one
  re-fetches rather than being handed the code, because the link carries his
  OWN name. The old room empties and jaffre's reaper collects it; nothing
  on jaffre's side changed. Any dad may press it, armed on the first press,
  because the men at the table decide whether to start again and a game in
  progress ends for all of them. The random half is also what stops a
  stranger sitting down by guessing the slug.
- **The name is cut to jaffre's twenty** (`tableName`) on the way in, and the
  turn nudge compares on the cut name. A dads name may be 32, and a longer one
  came back on a `turn` that matched nobody.
- `event.origin !== JAFFRE_ORIGIN` is the whole security boundary on the way
  in — any page can postMessage at us, and a table event reaches the room and
  can push to a phone. The matching check on jaffre's side takes the target
  origin from the **referrer**, so a page cannot nominate someone else as the
  recipient.
- Every framed dad relays the same jaffre event to the room. Since the room
  stopped writing lines, the only one it acts on is `turn` (a push to the dad
  it names); the rest are the panel's own `table-note`. `tableSaid` survives
  for its tests only.
- **The table stays mounted; the prompts and board do not.** Unmounting the
  iframe restarts the game; keeping the other two alive shows data that was
  true when the page loaded. The e2e caught that regression — keep it.
- **But it is not mounted until it is first opened** (`tableEver` in
  `Room`). Mounting it for every dad on arrival kept a socket to jaffre open
  from every phone in the room all evening — nobody's game — and meant
  jaffre's reaper never saw the room empty. The frame now relays only for the
  dads who opened it, which is the men at the table and exactly who a `turn`
  is about.
- **A failed fetch is not the end of the table** (2026-12-22). Because the
  panel stays mounted, its one fetch ran once: a single failed request left
  "unreachable" and a Close button, and closing and reopening changed nothing
  until the app was reloaded or another dad started a new table. The message
  now has a button, and reopening asks too — only while there is no table,
  since a loaded one may hold a game in progress. The button is `askAgain`;
  `retry` is the other thing, reloading a silent frame.
- **A frame that loads and says nothing is the Safari case.** Safari
  partitions — and can block — storage in a third-party frame, and jaffre's
  identity is localStorage-only, so it can fail there as a blank panel rather
  than an error. Nothing about that is detectable across origins, so
  `TableColumn` waits `SILENCE_MS` for any bridge event and then offers the
  own-tab link and a retry, above the frame rather than instead of it. Covered
  by an e2e with a deliberately mute stub.
- **A reconnection does not clobber a countdown.** `noteAfter` is the table's
  one line of status, and a `reconnecting` event used to overwrite whatever
  was there — so a seat counting down to a bot swap lost the count and the
  dads lost the only sign the table was going to unstick itself. Reconnecting
  now only claims the line when nothing else holds it.
- jaffre's half lives in `jaffre/apps/web/src/embed.ts`, on `main` and
  deployed. The two sides share a vocabulary but no code.
- **The quiet seats never become lines** (2026-09-11). The bridge grew
  `turn` (a sitting player's turn has run to the last 20s), `away` (a seated
  dad dropped, with the bot-swap countdown; 0 means the bot has it), `back`,
  and `connection` — still `v: 1`, because an unknown kind was always
  dropped. `tableSaid` returns null for all four: they are said in the
  panel's own head (`table-note`, a countdown that clears itself) and, for
  `turn`, pushed to the ONE dad it concerns, joined on the display name
  jaffre was handed on the way in, at most once every three minutes. A line
  in the room saying a man's turn has sat for twenty seconds, every hand,
  would be furniture.
- **Whoever won the last game wears gold** (2026-09-24, migration 0022,
  `groups.champions`). jaffre's `game-over` grew `winners` — the HUMAN
  names on the winning team, bots left out (jaffre `c48042b`, `winnerNames`
  in its embed.ts) — still `v: 1`, optional, so an older jaffre crowns
  nobody and changes nothing. The room joins the names the way a turn
  nudge does (`tableName`), stores `{ids, at}`, sends a `champions` frame
  and puts it on the hello; `Face` paints that dad's pair in `--gold`,
  whichever pair it is, until the next game ends — which replaces the
  crown, or takes it off when no human won — or for a week
  (`CHAMPION_FOR_MS`). Every framed dad relays the same game-over, so the
  same crown inside a minute is dropped — claimed in memory BEFORE the first
  await (`crownClaim`, 2026-09-25), because the check against the stored
  crown sat behind two D1 round trips and the next relay slipped in between
  and crowned again. The roster says it in words, sr-only,
  because to a screen reader a face is decoration. The frame is trusted like
  the turn nudge: a dad could crown himself by hand, and among five friends
  that is a joke, not a threat. `--gold` is a token in all four blocks and
  audited against the page at 3:1.
- **`.table-frame` is a flex column, not grid rows.** With rows, the "isn't
  answering" notice took the stretchy row and the game got the leftover one
  — two thirds blank and the table squashed, on exactly the browsers that
  show the notice.

## Two languages

- **FR and EN, chosen per dad and remembered per device.** Not per group: two
  dads read the same conversation in different words. What a dad TYPED is never
  translated — only the app's own voice.
- `src/shared/dictionary.ts` holds every string in both, keyed. It is pure and
  React-free so the worker-pool test can import it; `src/web/i18n.tsx` is the
  context around it. `test/i18n.test.ts` holds the two sides level — same keys,
  same placeholders, nothing left in English on the French side.
- **The room's own lines are facts, not sentences.** `src/shared/said.ts` has
  the `Said` union; `messages.meta` (migration 0007) carries it and `body`
  keeps the English. A row with no meta — everything written before 0007 —
  renders its English body, which is the right answer for it.
- **The curated hundred carry both texts** (`prompts.body_fr`, migration 0008).
  One pool, one deterministic pick, two texts: a dad reading in French answers
  the same question as everyone else. A prompt a dad writes himself has only
  what he typed, and `promptText()` falls back to it.
- Anything with a count needs both plural forms (`plural(lang, n)`): French
  keeps the singular for zero, English does not.
- **A key nothing asks for fails a test** (2026-12-27). Fifteen had been left
  behind by controls since reworked (the old RSVP toggle's `n.youre_*`, the lone
  invite button's `home.invite`…), shipping to every phone in both languages
  with the bundle about a kilobyte under its budget. TypeScript does not see an
  unused key and the two sides were level, so nothing said so.
  `test/dictionary-use.test.ts` greps `src/` for each one. Plurals are matched
  on the template that builds them; the rest are listed with a reason, and for a
  prefix as wide as `call.` the endings are named, or the whole screen would be
  excused.

## Light and dark

- The OS is still the default. `[data-theme]` on the root element is an
  explicit override — a laptop that never flips to dark left a dad no way to
  ask, and "change your OS setting" is not an answer to give a friend.
- The two override blocks repeat the palettes because CSS cannot alias one to
  another. **`npm run audit:contrast` fails if they drift** from the base and
  the media-query block, so the duplication is policed rather than trusted.
- Theme and language are stamped on `<html>` by a script in `index.html`,
  before the first paint. React only keeps them in step afterwards.

## Look and feel

- **Tailwind + Radix + lucide, on our own palette** (2026-09-10). This
  reverses M7's "no library, browser defaults": controls looked like text,
  there were no icons, and the whole thing read as a document rather than as a
  screen.
- `src/web/ui/` is the whole of it: `Button` (cva variants — plain, primary,
  quiet, danger; sm/md/icon), `Sheet` (Radix Dialog), `Switch` (Radix), `cn`
  (clsx + tailwind-merge, so a caller's class beats the component's).
- **The palette is still tokens.css.** `@theme inline` hands the same variables
  to Tailwind, so `bg-paper`, `text-ink` and `border-line` follow light, dark
  and the explicit override — and `audit:contrast` still reads the hexes.
- **No rule dresses a bare element any more.** `button`, `input`, `select` and
  `textarea` had defaults from M7; they reached into controls that never asked,
  and 0.75rem of side padding on `button` put the Radix switch thumb 13px into
  its track and hanging off the right end. Every control carries its own class.
  Do not add an element selector back.
- **The hand-written CSS lives in `@layer components`.** Tailwind's utilities
  are layered, and an UNLAYERED rule beats a layered one however specific: a
  bare `button { background: … }` silently defeated every `bg-*` in the app.
  Layering it is what makes converting one component at a time possible.
- An icon-only control still carries its words — `aria-label` plus an sr-only
  span. An icon with no name is a button nobody can ask for, in a screen
  reader or in a test.
- **Every screen is on the kit now** — the door, the room, the composer, the
  call, the menu, the settings, the questions, the week, who's here, the table
  and the attachments. `tokens.css` is down from 1030 lines to ~860, and what
  is left is layout that Tailwind would have expressed worse: the room's grid,
  the message rows, the bottom-anchored list, the table frame.
- **A control is 44px, and that is the kit's default now** (2026-09-14). `md`
  was 40 while the composer's row, the header's icons and the call's buttons
  each asked for 44 by hand — the number this repo already called a thumb. One
  size, set once. `icon` is the same 44 square; `sm` and `iconSm` survive
  only INSIDE the conversation (the to-bottom pill, the table's head, the
  composer's remove), where a row of chat is what a bigger control costs.
- **`lg` is the one action on a sheet** (2026-09-15): 3.25rem, 17px, on the
  control radius — Save, I'm in, Add, Copy, Come in, and home's answers,
  which were the same button written out by hand. A `FIELD` is the same
  height on the same radius, so a field and the button beside it read as one
  row; it is a `min-height`, because the same class dresses the textarea.
  Everything a dad READS on a sheet or the door is 17px (`text-[1.0625rem]`)
  and its heading 17px semibold; the header's count line and the group's
  name (`text-xl`) keep pace. The conversation is deliberately untouched —
  in there the goal is the most lines on the screen, not the biggest.
- **The menu rows and the switch rows are 64px**, set at 1.125rem, on home's
  control radius, with 22px icons. They are a list a thumb picks from at arm's
  length, usually one-handed, and on a phone they are the whole content of the
  screen. A sheet header is `text-3xl` for the same reason: on a phone it is
  the top of the screen, not the lip of a panel. **The size IS the style** —
  the answer to an empty half-screen is bigger type, not more things on it.
  Checked at 390px in French as well as English: "Mets une soirée de gars" and
  "ta semaine à remplir" are the rows that would overflow first, and a menu
  row does not wrap.
- **Every choice of a few is one segmented control** (2026-09-25): home's
  three answers, the week's 1-5, and now Settings' language and theme — a
  track with the chosen segment filled (`TRACK` and `segment()` in
  `Toggles.tsx`). They were loose square buttons with an outline, the one
  screen where picking one of three looked different. The segments stay
  44px on a slim track so a row is no taller than before, which the fit
  suite measures. "Add a face" is "Ajoute ta face" in French now, and both
  buttons beside the face are the 16px body size, so the pair fits one row
  on a 390px phone in French; narrower still, they wrap.
- **One list, one row size.** Language and Theme sit in the same list as the
  three switches and were set smaller; a settings screen that answers three
  questions in two sizes makes a dad work out which is which.
- **Still lucide, considered and kept** (2026-09-14). Phosphor was offered and
  is a fine set, but its weights are reachable here through `strokeWidth`, its
  duotone and fill styles fight a near-monochrome palette, and the swap is 23
  files of renames for no change a dad would notice. The bigger feel came from
  size and spacing, which is where it always was.
- **The palette is "Ink and Salt"** (2026-09-11), and it is the app's own.
  What it replaced was borrowed: `#0b57d0` is Google's blue out of Material
  and `#b3261e` is Material's error red, which is most of why the app looked
  like nothing in particular. Near-monochrome now, with the one colour
  (`#28486b` light, `#9dbedd` dark) spent on what means something — a link, a
  filled button, the focus ring, the mark on the menu — and never on chrome.
  Changing a hex means changing it in FIVE places by hand: `tokens.css`,
  `index.html`'s two theme-color metas and its pre-paint script,
  `src/web/theme.ts`, `public/manifest.webmanifest` and `public/icon.svg`
  (then `npm run icons`). An e2e pins the dark `--bg` as an rgb triple for
  exactly that reason.
- **One webfont, on names and titles only.** Bricolage Grotesque 700, the
  latin subset, ~40 KB, self-hosted in `public/fonts/` — a private room should
  not tell Google who opened it and when. It is carried by the `.display`
  class and reaches three things: the door's wordmark, the group's name in the
  room header, and a sheet's title. **Nothing a dad reads a sentence of ever
  changes face** — the conversation, the composer, the week and the questions
  stay on the system stack, which is both the readable answer and the free
  one. This reverses the earlier "no webfont" rule: a near-monochrome palette
  has to get its identity from somewhere, and this is the cheapest somewhere.
  It is preloaded in `index.html`, `crossorigin` even though it is same-origin,
  because a font is always fetched in CORS mode and without it the browser
  downloads the file twice.
- **Plain is still the brief for words.** No gradient, no
  shadow, no pill, no uppercase label — and no box, eyebrow, badge or count
  where the words alone do the job. One system font stack, seven colours,
  hairline rules, and the browser's own defaults wherever they are already
  right. If a change adds decoration, it is going the wrong way.
- **But it moves** (2026-09-22), which reverses "plain" for everything that
  is not words. Played with on a phone it was right and dead: nothing answered
  a press, a sheet appeared rather than arrived. The motion section at the
  bottom of `tokens.css` is the whole of it — one spring, `motion-rise`,
  `-fade`, `-pop`, `-tick`, `-sheet`, and the mark putting its glasses on
  (`Logo motion="on"`, and `"live"` nodding while a night is on). A press
  scales to 0.97. Short, always: a press answers inside 100ms, an arrival
  inside 300. **All of it stops for `prefers-reduced-motion`**, and the a11y
  suite runs that way on purpose — axe measuring contrast mid-fade reports
  half-transparent colours nobody reads. Only lines that ARRIVE ease in; the
  backfill does not, or opening the app is five hundred lines rising at once.
  The `animate-in`/`fade-in` classes that were here before were never defined:
  nothing animated at all until this.
- **The glasses are the app's symbol** (2026-09-23), and every move that is
  more than a press is built on them. `Logo` has three motions (`on`: they
  come down; `live`: they nod while a night is on; `glint`: a light across the
  lenses while something is loading) and `Glasses` is the pair on its own.
  - **The splash** (`Splash.tsx`) plays once per load over the room, which is
    already connecting underneath: the face, the glasses coming down, then a
    zoom into the left lens until it is the whole screen. The lenses are cut
    through the ground with an SVG mask, so the app is what shows through
    them, smoked until the zoom lifts the tint. `pointer-events: none` and
    `aria-hidden`, so nothing waits on it — not a dad, not a test.
    **Two rules it learned the hard way.** It is ONE screen-sized SVG in which
    only the mark scales: scaling a whole SVG with a big ground in it past a
    hundredfold zoom ran Chrome out of tile memory and crashed ten e2e specs.
    And it is driven frame by frame from JS (attributes set in a rAF loop),
    not CSS: Chrome does not reliably repaint an SVG MASK whose contents move
    by CSS animation, and the see-through holes lagged the drawn glasses.
    The lenses have FRAMES in the accent (in dark mode the face and the chat
    are both near-black, and without a rim nothing says where the glass
    ends), and the zoom is geometric (`zoom ** eased(t)`), ~620ms — a slower
    tempo was tried and asked to be put back.
  - **"Go and talk" plays the splash, as a variation** (2026-09-23): the same
    film quicker (~850ms against 1650), through the RIGHT lens where opening
    the app goes through the left, and with CLEAR glass where the opening
    has smoked. `PACE` in `Splash.tsx` holds both — related, never a replay.
    The screen underneath switches as the glasses start down (`onCovered`),
    while the blue covers everything and before the lenses are windows, so
    the chat is only ever seen through them. **Its own animations were tried
    and taken out**: a zoom from the mark on the door's button, then that
    button growing with the face. Neither felt right to the man using it.
  - **Going back is just going back.** No animation: the way in is the
    moment, and the way out was one more thing to sit through. The reverse
    zoom (a view transition, `lens.ts`) was built and removed on request.
  - **Every face wears his glasses, everywhere** (2026-09-24): `Face` draws
    them itself — home, the header, the conversation, the roster, the week,
    Find and Settings. They used to appear only while he was in or typing,
    and a man who chose aviators and saw nothing change thought choosing had
    done nothing. What was a SIGN is now a MOTION on top: a dad who is in has
    them come down (`wear="drop"`), a dad typing has them bob. The svg
    carries `data-glasses` so an e2e can ask which pair is on.
  - **And they are HIS pair** (2026-09-23, migration 0020): shades, aviators,
    round, square, 3D or ski goggles, chosen from one button beside "Add a face" in Settings that opens
    the six (`GlassesPicker`) — a row of all six cost the sheet 91px and ran
    it past the bottom of a small phone, which the fit suite measures. `GLASSES` in protocol.ts is the allowlist, checked in
    `PUT /api/me/glasses`; the app's shades are stored as NULL, because they
    are what a dad who never chose already wears. They ride `hello.members`
    and the `member` frame — and the room READS them from D1 whenever it
    sends a `member` frame, arrival included, because a change of name or
    face does not know about glasses and a frame without them would take
    them off every screen. Not optimistic, for the same reason as a keep.
    The app's own mark always wears the shades: it is the brand, not a dad.
  - **He can put them on his eyes** (2026-09-24, migration 0021,
    `members.glasses_fit`). A photo's eyes are wherever the camera put them,
    and one fixed spot sat a pair on foreheads and chins. "Fit them on your
    photo" turns the picker's popover into `GlassesFitter` — a second step
    in the same popover, because a button of its own would cost Settings a
    row the fit suite does not allow. Its footer wraps and its reset says
    "Centre them" / "Recentre-les": "Remets-les au milieu" beside
    "Enregistre" hung fifty pixels past a thirteen-rem popover, and English
    fit by six. He drags (or uses the arrow keys) and
    sizes with a slider; `{x, y, s}` is a share of the face's size and a
    scale, clamped by `parseFit` on both sides, so it holds at 18px and at
    144px. Only over a photograph, and cleared by the face routes whenever
    he sets a new photo or takes his off: a fit belongs to one picture's
    eyes. `Face` applies it with the CSS `translate` and `scale`
    properties, never `transform`, which the typing bob already is. The
    area refuses `dragstart`: the photo is an `<img>`, and the browser's own
    image drag cancelled the pointer after one step — the e2e found it.
  - **A dad typing wears his glasses bobbing** on his face in the header
    (`face-typing`), so who is typing can be seen without reading.
  - **What the splash DOES runs on timers, never on animation frames.** The
    switch to the conversation used to fire inside the frame loop, and a
    browser that is not painting (a background tab, a phone waking, a loaded
    machine) runs no frames — "Va jaser" pressed and home still showing. A
    flaky French e2e found it. Frames only draw.
  - **Every press is its own film** (2026-09-24). `entering` is a COUNT and
    the splash is keyed on it. As a flag, a second "go and talk" inside the
    first film's ~850ms — in, back out, in again — set `true` over `true`,
    React ignored it, and the button did nothing. That was the rest of the
    French flake: its test goes in, out, through Settings and in again in
    under a second, and CI is fast enough to land inside the film every
    time. A CI trace (`on-first-retry`) is what showed the second press.
    `home.spec` now holds the clock still (`page.clock`) and asserts the
    splash is still up when the second press lands: racing it by speed
    passed on a slow runner whether the bug was there or not.
  - **Somebody arriving is a face, not a line** (2026-09-23): his face pops
    into the header's stack with a ring going out from it (`face-arrive`).
    The roster the screen finds on opening is the baseline, not news. The
    timer that takes the ring off is NOT tied to the effect's cleanup — a
    second dad arriving inside the moment re-runs it, and cancelling the
    first timer would leave his ring on for good.
  - **Pull home down to look again**: the mark appears in the space the
    thumb opens with its glasses sliding down its nose (`Logo slide`), and
    glints while home re-reads the night. Touch only, from the top.
  - **Every dad has a colour** (`dadColour.ts`, a hash of his id, so it
    never changes and nothing is stored): the ring on his face everywhere,
    and his name in the conversation. Six, in all four palette blocks, held
    to TEXT contrast in both themes because a name is text — the audit
    checks all twelve pairs and the override blocks' drift.
  - **The dad holds a prop on each sheet's title** (`Pose`): a mug for the
    week, a calendar for the night, a question for the questions, and so on.
    Decorative; the title is the name.
  - **A full table is four** (Jaffre's seats), and it is the one thing on
    home worth a moment: "Full table" in the accent on the SAME line as the
    countdown (home is measured to fit a 667px phone, so the news costs no
    height), and once per evening per phone (`dads.full.<occurrence>`) the
    card swells, a ring goes out, and every face's shades come down in a
    wave. The faces remount once to play it, on a counter that never resets
    — resetting it replayed the wave a second time.
  - **Typing is a pair bobbing** beside the names, with the sentence sr-only.
  - **Waiting glints**: the header while the room opens or reconnects, and the
    "…" of who is coming (the words stay "…", which a test pins).
  - **An empty room is the face**, putting its glasses on above "nobody has
    said anything yet".
    All of it, splash included, is absent for `prefers-reduced-motion`.
- **The menu is one grouped list** (2026-09-22): the list draws the border
  and the hairlines, a row (`ROW` in `Menu.tsx`) carries no box of its own,
  and its focus ring sits INSIDE the row because the list clips. It lives
  only behind the conversation's Menu now; on home the door is alone in
  `home-actions`, so a tall phone has one gap — between the night and the way
  in. `ITEM` stays for the boxed rows elsewhere (`MyRooms`, `Questions`).
- **The door's language is a small pair in the corner** (`LangToggle compact`),
  still named EN and FR.
- Light and dark both ship, following the OS via `prefers-color-scheme` —
  see **Light and dark** above for the override a dad can ask for.
- `npm run audit:contrast` checks every rendered pair **in both themes** and
  exits non-zero on a failure. Run it after touching a colour.
- `border` separates rows that read fine without it and is not gated;
  `border-strong` is what makes a control findable and is held to WCAG 1.4.11.
  Keep that distinction — it is why buttons and inputs use the stronger one.
- The message list is bottom-anchored via `margin-top: auto` on its first
  row, not `justify-content: flex-end` — the latter clips the top of a scroll
  container once the content overflows.
- `src/web/messageGroups.ts` turns messages into rows: consecutive lines from
  the same dad drop the repeated name, and each day opens with a divider. It is
  pure and tested; keep the rendering dumb.
- Nothing in `tokens.css` is per-component colour: every rule reads a token,
  so a palette change is one block, not a search.

## Production (M8)

Live at **dads.marcportal.com**. D1 `dads`
(`85eeefc6-39ed-4189-b2ea-a4c58dc8649c`), `SESSION_SECRET` set as a Worker
secret, custom domain bound by the route in wrangler.toml.

- **The Workers runtime caps PBKDF2 at 100,000 iterations** and throws
  `NotSupportedError` above it. **Local workerd does not enforce that**, so
  120,000 passed all 140 tests and then 500'd on the first real join.
  `test/auth.test.ts` now pins the constant. Treat every other crypto
  parameter the same way: local agreement is not production agreement.
- Changing the iteration count invalidates every stored invite hash, because
  the hash is the derivation. Rotating it means re-running
  `group:create --code "<same code>"` for each group.
- Deploy is `npm run deploy` (build then `wrangler deploy`). Migrations are
  separate and go first: `npm run migrate:remote`.
- `npm run backup` writes `backups/dads-YYYY-MM-DD.json` — every D1 table, plain
  JSON, gitignored. D1 Time Travel covers thirty days and the mistake you
  notice this month; this covers the one you notice in June. R2 blobs are not
  in it, only their records.
- `npx wrangler tail --format json` is how you find out what actually threw.
  The Worker's `[observability]` block is what makes those logs exist at all.
- **The app reports its own failures (2026-10-01).** On 09-30 the room had
  three dads, one of them opening it on a given day, and nobody to test with.
  A room that small does not write in: a photo that never sent is a photo
  sent by text instead. Workers Logs kept what the Worker threw for a few
  days and nobody read them; nothing kept what a PHONE saw go wrong. So both
  write to D1 `oops`, and `npm run oops` groups it by kind (`--all` for each
  with its stack, `--days`, `--local`).
  - Server: the Worker's `fetch` wraps everything (a bare 500 as before, now
    written down); the DO's `noted()` wraps frames and the alarm and RETHROWS,
    because a failed alarm is retried by the runtime and that is worth keeping.
  - Phones: `window` errors and rejections, React's `onUncaughtError` /
    `onCaughtError` (so a sheet that fails to load is heard), and by hand the
    faults nothing threw for: the outbox giving up on a line, a refused frame
    other than `gone`, a call pair going `failed`, a microphone that would not
    open (NOT one he refused), an upload the server 500'd, `/api/me` failing.
    Deduped per page, twenty per page.
  - Open to the door, since a failed join is the report most worth having;
    other origins are already refused. What stops a script is the hourly cap
    (30 per dad, one bucket shared by everybody without a session), dropped
    quietly. No foreign keys: a report must land even about a gone room.
  - Never what a dad typed — no line, no name, no word. The user agent is
    kept so an iPhone can be told from an Android.
  - The Prove Room's own runs land here too; `npm run oops` prints the room's
    name so they can be told apart.

## The call (voice and camera)

- **Perfect negotiation, not one-sided offers.** Both sides open the
  connection and `negotiationneeded` sends the offer; `polite = me > them`
  decides who yields when two cross. This is not only about glare: a camera
  toggle needs a FRESH offer, and a design where only one side may offer
  leaves the other side's camera inert.
- A `failed` connection calls `restartIce()`, it does not tear down. The
  roster has not changed, so nothing would ever rebuild it — the pair would be
  deaf to each other for the rest of the evening.
- `/api/ice` is fetched **once per call**, memoised. It is `no-store` and each
  hit mints TURN credentials; per-candidate fetches put a round trip in the
  ICE path dozens of times.
- Every remote `<video>` is muted. Sound comes from the `<audio>` elements, so
  a camera going on or off never interrupts it and nobody is heard twice.

- A full **mesh**: every dad connects directly to every other. Wrong for a
  hundred people, exactly right for five — no server in the media path,
  nothing to run, nothing to pay for.
- The handshake rides the room's **existing websocket**. No second connection
  to open, authenticate or keep alive, and the room already knows who everyone
  is. The DO relays `rtc` frames verbatim and names the sender itself, so a
  browser cannot claim to be somebody else.
- `useCall` decides who offers with `me < them`, identically on both sides.
  Without that rule two simultaneous offers collide and neither connects.
- Candidates that outrun their description are queued and added once it lands.
- Mute disables the track; it never removes it. Removing would renegotiate and
  make everyone's tiles flicker.
- Being in the room and being on the call are different things: `inCall` lives
  on the socket attachment, so a dropped connection is off the call by
  definition.
- `/api/ice` mirrors jaffre's: STUN unconditional, TURN a bonus, **never
  errors**. `TURN_KEY_ID` / `TURN_KEY_API_TOKEN` are set in production from
  the Realtime key `dads-key` — its own key, not jaffre's, so rolling one app's
  token never reaches the other. Without them it degrades to STUN-only, which
  covers most home connections but not a strict NAT.
- e2e uses Chrome's fake devices (`--use-fake-device-for-media-stream`) and
  checks the mesh really reaches a peer connection. Whether a human can hear a
  human is not something a headless browser can answer.

## Home

- **The app opens on home** (2026-09-12), not in the conversation. The first
  question a dad has when he picks up his phone is not "what was said": it is
  when the night is, and that used to be a countdown that only appeared inside
  24 hours.
- **Home asks ONE question** (2026-09-14): are you coming on Thursday. The day
  and the hour stacked in the biggest type in the app, how far off it is, who
  has said yes, one button to answer with — and then a door into the
  conversation, because talking is what the night is for. It was two blocks
  before that and four before them; a screen that asks two questions gets
  neither answered. Who is about came off it (the header counts them, and that
  count is the way into the roster) and so did what is waiting for HIM, which
  lives behind the Menu button and carries its own mark. Anything proposed for
  this screen has to displace the night or the door, not join them.
- **With no evening to come, the ONE question becomes "when's the next one?"**
  (2026-09-17). The card keeps its shape, its size and its type: a group with
  nothing on the books has the same question as a group with a night, a louder
  one if anything, and the old "No dad night yet" was a whisper. It shows the
  two days the most dads can do, **one to a line** (`NextDays.tsx`,
  2026-09-25): each a leaf off a tear-off calendar — the month in a band, the
  date big in the display face — then the weekday, "3 can, 1 might" and the
  faces of who can, glasses down. The leader wears the accent, the runner-up
  ink; with nobody marked it is an empty leaf with a "?". It was one
  sentence, "3 can — Thu, Oct 2 · 2 can — Sat, Oct 4", which was the answer
  written as a footnote. The rows are not buttons: the one button under them
  opens the calendar, and two controls for one question is one too many.
  `fit.spec` measures it in French at 667, where the question wraps. The
  MONTH GRID itself stays in the sheet — it is the right way to answer this
  and the wrong thing to put on a screen that has to fit a 667px phone with a
  door and four menu rows under it.
- **Home is the card and the door, and Settings in the corner**
  (2026-09-25, reversing "the menu is on home" of 2026-09-15). The rows
  under the door are gone: the door ("Va jaser") is the only thing under the
  card, and bigger for it — a door, not a row. Settings is a round icon at
  the right of home's header (`home-settings`), and **the invite lives
  inside Settings** (`settings-invite`, the first row of "In this room"),
  from either screen; the conversation's Menu has no invite row. Questions,
  the week, the table, Find and the rooms are all behind the conversation's
  Menu, which is also where "a question for you" / "your week to fill in"
  are said now — home no longer carries those marks. To pay for the invite
  row, Sign out sits on the "On this device" heading's row, because
  Settings fills a 667px phone. **There is no Dad night row anywhere**:
  home's card IS the night and carries its own way into the sheet
  (`dad-night`). e2e: `menu(page)` steps into the conversation and presses
  Menu, `settings(page)` and `invite(page)` go through home's corner,
  `home(page)` is `talk`'s mirror, and `night(page)` goes home and opens
  the card (`e2e/talk.ts`; `prod/names.ts` has `home`).
- **The card is the one place the app is not square.** `--radius-card` and
  `--radius-control` against the app's own 4px: a screen with a single thing on
  it reads as being ABOUT that thing when the thing has an edge. The surface is
  `--bg-soft`, the same panel the composer and the sheets use — no new colour,
  and `audit:contrast` already checks text and muted on it in both themes.
  **The shapes are passed as Tailwind classes, not as CSS**: utilities are
  layered after the hand-written sheet, so `rounded-app` on the Button would
  beat a `.home-go { border-radius }` rule. `cn` resolves it the caller's way.
- **The display face touches a fourth thing**, and the first that is not a
  name: the day and the hour on home. It was the door's wordmark, the group's
  name and a sheet's title. Still nothing a dad reads a SENTENCE of.
- **Both answers until he has given one, then a single button showing what he
  said.** Pressing it changes his mind. Not a toggle from the start: an RSVP is
  announced in the room by name, so a man who cannot come must not have to say
  he can and then take it back — that is two lines in the conversation about
  one evening. What the press does is in the accessible name, never on the
  screen; a label explaining a button is a button that needed explaining.
- **It is a VIEW, not a route.** `data-view` on `main.room`; the socket, the
  call and the table all live above it. So switching costs nothing, presence
  is live rather than polled, and going in is instant rather than a reconnect.
  Home sits BESIDE the stage and the stage is hidden with CSS — taking it out
  of the tree would unmount the table's iframe and restart a game.
- **The unseen count is DERIVED from the last line he looked at, never
  tallied.** `seen.ts` keeps that mark per device (per DAD since 2026-11-02:
  "One seen mark per dad, not per phone", at the end); the count is
  `messages.filter(seq > mark).length`. It used to be an accumulator starting
  at nought each load, so every backfilled line incremented it and opening the
  app on a conversation he had already read announced forty-one new ones. A
  reload, a reconnect and a backfill now all agree because they are all
  reading the same mark. Pinned by an e2e that reads, reloads, and expects
  silence.
- A dad who has never opened the room on this device has NOTHING to catch up
  on: the mark starts at the newest line he was handed. The archive is not a
  backlog.
- **The header has two shapes, split on the view** (2026-09-15). On home it
  is the group's name and the head-count, and Settings as one round icon on
  the right (2026-09-25); the call is joined from the conversation. In the
  conversation it is one slim row: the way back, the head-count and the night
  line as the only information, and the call and the Menu as plain 44px icons
  with their words sr-only. The group's name is still the page's h1 there,
  only `sr-only` — he came in from a screen that said it in the biggest type
  in the app, and every row the bar takes in the conversation is a row of
  conversation it costs.
- **The table is offered only from the conversation**, which is the only
  place the menu is: the table takes the room's place on a phone
  and sits beside it on a laptop, and from home there is no room for it to
  take. e2e that opens it must `talk(page)` first.
- **The way back is its own control**, first in the header, the way every app
  on a phone does it. It was the group's name with a chevron, which is the
  convention on a desktop and something nobody finds on a phone.
  Its hit area reaches UP into the header's own padding and never down:
  reaching down put it over the night line below, which — being later in the
  document — quietly swallowed every tap meant for home.
- **`.quiet` means muted, `.error` means danger.** They shared one rule and
  both painted danger, so an empty room announced "nobody has said anything
  yet" in alarm red, and so did a file's size while a dad was picking it. Red
  is for what went wrong.
- **The way in says how many.** A dad who only came to talk spends one tap and
  sees the count on the button he was going to press anyway. Going in clears
  it: a count that survived walking through the door would be a badge rather
  than an answer. Read through a ref so scrolling inside the conversation
  never retriggers it.
- **The door carries the app's own mark** (2026-09-16), and nothing else on
  the screen does. It was a filled bar with a word on it, exactly like "Set
  dad night" in the card above, and read as one more answer. Now it is the
  shape of the rows under it — mark left, words, arrow right — taller, and
  the only one filled. `Logo.tsx` is `icon.svg` minus the square: the face
  in `currentColor`, the glasses cut through to a `hole` the caller names, so
  on the primary button it is the text colour with the fill showing through
  and needs no colour of its own. The artwork's fixed hexes would have put a
  pale face on the pale-blue accent dark mode uses. Decorative, `aria-hidden`:
  the words beside it are the name.
  **Since 2026-09-25 the door is a speech bubble**, because talking is what
  it is for: the face big on an accent disc sitting up out of its top edge
  (`.home-go-face`, ringed in the ground so it stands in front), the words
  in the display face — the fifth thing that face touches — and a tail off
  the one sharp corner, bottom left. It tilts under a hover and a press. Its
  radius is `rounded-[1.75rem]!` and `rounded-bl-[0.375rem]!`, IMPORTANT on
  purpose: the kit's `rounded-app` is a theme radius tailwind-merge does not
  recognise, so it survives beside a caller's radius and, being later in the
  CSS, wins — the bubble rendered square until that was found.
- **In an empty room the mark starts at nought once the room has said
  hello.** `useSeen` takes `ready` (`connection === 'open'`) for that. It
  used to wait for a line to anchor to, and that line became the mark — so
  the first thing ever said in a group was the one thing the door never
  counted. The first test in `home.spec.ts` pins it, first because the group
  is empty only once.
- **A new line is unseen unless the conversation is on the screen.** `watching`
  is `view === 'talk' && !tableOpen`. The table used to fall through that
  check and count nothing at all.
- **Home is a LIVE screen, and the night is part of what is live.** Presence
  comes off the socket, but the night was fetched once at mount, so a dad
  sitting on home watched the list of who is coming go stale while the room
  said otherwise a foot below. It re-reads on the newest `rsvp` or
  `item_added` seq — that kind of line, not any line, because a chatty evening
  is not a reason to re-read the night thirty times.
- **Home never asserts a fact it has not been told.** Who is coming is fetched
  rather than pushed, and home paints before the answer lands — so nothing at
  that moment means "I do not know", and printing "Nobody has said yet" is the
  app inventing bad news about turnout and correcting itself a second later.
  It shows `…` instead, which is the vocabulary the roster sheet already uses.
  The same rule once covered the roster on home, back when home had one.
- **The header does not repeat what home says.** The night line is hidden on
  home, where the same thing is the first item on the screen at four times the
  size — and so are the Menu and call buttons and the mark. The mark is on
  the Menu button in the conversation, where the rows are behind it.
- **Who is coming reads at ink**, under the day and the hour: it is the thing
  that actually decides turnout, and it was the same grey as everything else.
- e2e: `talk(page)` (`e2e/talk.ts`, and `prod/names.ts`) steps into the
  conversation and is idempotent, because these suites walk through screens
  and it must not matter which one the last step left him on.
- **"What this is"** (2026-09-30). Before showing the app to people who have
  never heard of it, the door's line ("somewhere to talk about it, and a table
  to sit at while you do") said what it had, not what it was for, and a dad
  who followed an invite link saw only "you've been asked in". The door now
  says it in one line to everybody, the invited included: a few dads,
  one night together, and a chat for the days in between. Home repeats it
  behind a "?" beside Settings, with the one instruction that matters: say if
  you're coming. It was asked for shorter, in a dad's words rather than a
  product's; it is two lines on purpose, and home's one question is untouched.
  Not "a few of us dads": a stranger opening his own room read that as
  somebody else's club. Still dads, on purpose; the app is about being one.
- **An answer that did not save says so** (2026-12-24). `answer` swallowed its
  error, so on a dropped connection the three answers looked like buttons that
  did nothing; the night sheet had the same silence, fixed the day before. Home
  has about ten pixels spare on a 390×667 phone, so the line stands in for the
  quiet row under the answers rather than adding one. That row is the only way
  into the night from home, so the line also goes after six seconds, or on the
  next re-read that works. Failed reads on home stay silent, on purpose.

## A room of your own

- **Anybody at the door can open a room** (2026-09-17), which reverses
  PLAN.md's "group creation is a seeded script/CLI, not a public flow".
  `scripts/create-group.ts` stays — it made the real group and it is how a
  code is rotated — but it is no longer the only way a room exists. What that
  costs is that this app is now open to whoever finds the address, and three
  things pay for it: three rooms per address per day (counted in
  `join_attempts`, its own bucket so a wrong code and a new room cannot lock
  each other out), a four-character floor on the word, and the word being
  unique across every room.
- **The word is a fingerprint now, not a scan.** Joining used to run a
  100,000-iteration PBKDF2 against every group in turn until one matched,
  capped at fifty. With one room that is one derivation; with rooms anybody
  can make it is two failures waiting — past the fiftieth room a dad with a
  perfectly good word is told it opens nothing, and every wrong guess costs
  fifty derivations. `invite_code_lookup` is the normalized word HMAC'd with
  the Worker secret, UNIQUE, so a word finds its room in one indexed read and
  PBKDF2 only verifies. Keyed rather than plain for the reason the IP buckets
  are: a bare hash of a short human word is a dictionary attack against a
  stolen dump.
- **A room LEARNS its word on the first join, rather than being told it.**
  The fingerprint is keyed with the Worker's secret, and `create-group.ts`
  runs on a laptop that does not have production's — a secret you cannot read
  is the whole point of one. So rooms made by the script carry NULL, the
  bounded scan still finds them, and the first correct word anybody types
  writes the fingerprint for next time. Do not "fix" this by putting the
  production secret on a laptop.
- **Two rooms cannot share a word.** The door takes a word and nothing else,
  so a duplicate would hand a dad who typed the right thing a room full of
  strangers — the old scan gave him whichever row came first. The second room
  is refused, both by a SELECT for the clear message and by the UNIQUE index
  for the two that raced.
- **The door offers it under the question, never beside it.** Nearly everybody
  who loads that page was sent a word by a friend, and the screen should ask
  the one thing they came to answer. A dad who followed an invite LINK is not
  offered it at all: he is already being let into somebody's room.
- **Opening a room lets him in on the same submit.** The room, its first
  member and the cookie are made together. Asking a man to type the word he
  invented thirty seconds ago is asking him to prove he is himself.

- **The word is the creator's to change, and the room is his to hand on.**
  Owning the switches without those two was half a feature: a word that got
  out could be changed by nobody in the room — the only rotation was a script
  on a laptop with the repo on it — and a creator who drifted away froze the
  switches for the other four for ever. `PUT /api/rooms/word` and
  `PUT /api/rooms/owner`, both creator-only, and neither says anything in the room.
- **The app can never show the current word**, here or anywhere: it is kept as
  a PBKDF2 hash and nothing knows the plaintext, which is the same reason an
  invite link carries its own secret. The form only ever SETS a new one, and
  the line in the room says the word changed without saying what to.
- **Changing the word kills the invite links that were out.** They are a
  separate secret and rotating the word does not technically touch them — but
  a man changing the word is closing a door, and leaving keys on the step that
  still open it would make the feature a lie. Everything else survives, as
  `--rotate` has always promised: the members, the archive, the board.
- **Handing it over is one way.** Once it is his, getting it back is him
  handing it back, which is the honest shape for a thing exactly one man
  holds. The client arms the button and puts his NAME in the confirming label,
  so the second press is about a person rather than a control.
- **Who owns it rides the socket, like the switches do.** An `owner` frame,
  seeded from the session and kept current after — the man it was handed TO
  must not have to reload to stop being told the switches are somebody else's.
- **A genuine arrival broadcasts a `member` frame.** `members` — everyone in
  the group — was only built at hello, so a dad already connected when
  somebody new came through the door did not have him until a reload: no face
  beside his lines, and not in any list of the group's men. Found by the
  handover picker being empty.

- **A phone can be in several rooms, and always could.** The device token is
  looked up per GROUP, so joining a second room never cost a dad the first and
  typing the first one's word again brought him back as himself with all his
  history. What was missing was any way to know which rooms he was in, or to
  get back without that word written down somewhere.
- **The device token is what proves it**, here as at the door: 256 bits this
  Worker issued, stored only as an HMAC. A browser holding one IS the man who
  joined, so switching needs no password and cannot reach a room he was never
  let into. `POST /api/rooms/mine` lists them; `/switch` mints the cookie for
  one of them and 403s for anything else, with no hint that it exists.
- **Switching RELOADS.** The socket, the session, the seen-marks, the night
  and every screen read from them are keyed to the group; starting again is
  the honest way to change all of it at once, and it costs what a tap costs.
- **The sheet is also the only way to GET another room.** A man already inside
  cannot reach the door, and both "start a room" and the word field live on
  the door — so they live in here too. Without that, the feature was a list
  that could never grow past one.
- **The row is in the conversation's menu**, which since 2026-09-25 is the
  only menu there is. It is present with ONE room, unlike the
  count beside it, because adding is what it is for.
- **A man may go by different names in different rooms**, and the list is the
  one place both are on screen: the room he is in says "you're here", the
  others say what he is called there.
- **"Join another room" says why, and never joins as "me"** (2026-12-24).
  Every failure, a lockout and a dropped connection included, read "That word
  doesn't open anything", so a dad with the right word was told it was wrong.
  It uses the door's own sentences now, from one shared file; a wrong word
  still gives no hint. A blank name was sent as "me", and the server takes a
  new name from a device it knows as a rename, so a dad going back to a room
  he was already in became "me" to everybody there. The field starts with what
  he is called here, and an emptied one is asked about, not filled in for him.
- **The rooms list froze, or lied, when the network failed** (fixed
  2026-12-25). A switch whose connection dropped threw past the line that
  frees the rows, so every room sat disabled on "Going…" with nothing said. A
  list that failed to load came back as an empty one, which looked like a
  phone in no room and took the way to leave this one off the sheet. The
  reader throws now, and the sheet says so with a Try again button. After a
  room is deleted a failed list still ends in a reload: the door sorts it out.

- **A dad can leave, and the creator can take one out** (2026-09-29,
  migration 0024). Rooms anybody can open are rooms anybody can end up in,
  and until this nobody could get a man out or walk out himself.
  **Gone is a mark, never a delete** (`members.gone_at`): deleting the row
  would take his name off his lines (the archive joins `members` for it) and
  cascade away his weeks. `depart()` marks him, overwrites the device token's
  hash with `gone:<id>` (the column is NOT NULL and unique per group), drops
  his push subscriptions, his RSVPs for nights still to come and his open
  poll votes — a yes for last month is a fact, one for Thursday a promise
  nobody will keep — and tells the room, which sends `removed` to his
  sockets, clears their attachments (so the close is not a wifi drop: no
  grace, no second "out") and closes them, then broadcasts `departed`.
  **Everything that means "the men in this room" filters `gone_at IS NULL`**:
  the session, the device-token rejoin, the rooms list, the handover target,
  turn nudges and crowns, and the board's empty rows (his filled-in weeks
  stay). `hello.members` KEEPS him, `gone: true`, because his face belongs
  beside what he said; every picker on the client filters it. A new query
  over `members` has to decide which of the two it is.
  **Removing is the creator's, and nobody's in a room with no creator** — not
  everybody's, which is the switches' rule: a switch turned wrong can be
  turned back, a friend taken out of his own room cannot. **The creator
  cannot leave while anybody else is in** (409 `hand_over_first`); the last
  man out may. **The word still opens the door afterwards**, and he comes
  back as a new dad; the creator's fold says so beside the word form rather
  than keeping a ban list. A dad removed while looking lands on the door
  with "You're no longer in …"; one who LEAVES gets no such line
  (`leavingRoom()`), because his own flow is already taking him to his next
  room or the door.
  **A phone asleep when he was taken out never hears `removed`**: it wakes,
  its socket is refused, and it would reconnect for ever with a cookie that
  opens nothing. So a socket that closes without ever having opened asks
  `/api/me`; a 204 is treated as `removed`, and a network that is down fails
  the fetch and changes nothing. The e2e drops the frame with
  `routeWebSocket`, because Chromium's offline mode leaves an open websocket
  alone — the first version of the test went offline and passed with the
  probe broken.

## The three switches

- **The three switches are the CREATOR's** (2026-09-17), and this reverses
  what stood here: they were any dad's to change and nobody's to own. They
  decide what the room IS — whether it asks a question every day, keeps a
  week, has a table in it — and a man who opened a room for a purpose should
  not have that purpose changed by whoever wandered in. It is still the
  GROUP's setting and not each man's: two dads seeing different menus is how
  a group stops sharing a room. What changed is who holds the switch.
- **A room with no creator keeps the old rule exactly.** `created_by` is NULL
  for every room made before rooms had creators, and for those the switches
  stay everybody's. That is not a gap to close later; it is what those rooms
  agreed to, and the real group is one of them.
- **The night, the board, the poll and keeping a photograph are NOT this.**
  There is still no admin for the things a group decides together — when to
  meet, what to try this week, which photograph survives. Ownership reaches
  exactly as far as what the room is made of, and no further.
- It is announced to nothing — a switch is not news, and the change reaches
  every open socket anyway.
- **A switch is a boolean or it is absent.** Anything else used to reach
  `Number()`, and a NaN bound to D1 is a NULL rather than a nought: the row's
  NOT NULL constraint threw and the dad got a 500 with a stack behind it. A
  non-boolean is a 400 now, and `null` still means leave it alone.
- **A switch or a sign out that did not go through says so** (2026-12-27). A
  refused switch slid back without a word. Signing out never looked at the
  answer: on a dropped connection the button looked dead, and on a 500 he saw
  the door while the cookie was still good, so a reload put him back in the
  room on a device he thought he had left. `leave()` throws now and Settings
  catches it. Neither goes to `oops` from the phone: being offline is not a
  fault, and the Worker records its own.

## What is in the room, and where

`Room.tsx` was a thousand lines holding home, the conversation, the composer,
the media, the seen-mark and every sheet. The "an effect behind a hidden
screen still runs" bug below is that shape biting. It is the wiring now, and
these are the parts:

- **`RoomHeader`** — the app bar. Presentational; the structural rules that
  stop it widening the page live with it.
- **`Lines`** — the conversation. Dumb on purpose: `messageGroups` decides
  what a row is, this only draws it.
- **`Composer`** — the field, the picker, the microphone and everything a
  half-finished line is. It owns that state, because nothing above it needs
  to read a draft.
- **`Sheets`** — everything behind the Menu button, which is the app's own
  model of itself. Each still mounts on open, so it reads fresh data.
  **Their code loads apart from the page** (2026-09-25, `React.lazy`), and
  `Room` fetches all of it in the background once home has painted
  (`preloadSheets`): home needs none of it, and a page loaded before a
  deploy already holds its sheets rather than asking for files the deploy
  removed. A failed fetch stays inside the sheet with a Reload button
  (`Failed`), because an error past React's root blanks the whole app.
- **`useSeen`** — what he has read and where the list is: the mark, the count,
  the follow-down, the tab title, the visibility rules. One hook because it is
  one question asked three ways, all answered from the one mark.
- **The divider-landing effect stays in `Room`**, because it is the only one
  that depends on what was RENDERED — whether `toRows` actually placed a
  divider, which it declines to do at the top of a list.

- **`RoomDO` is the object's surface and nothing else** (2026-09-29). It
  was 1,800 lines; now it is the upgrade, the frame switch, the close and the
  alarm, and what each does lives in `src/worker/room/`: `lines` (post, edit,
  retract, marks, the cid echo), `changes` (the change log and the resume),
  `hydrate` (attachments and marks from D1), `presence`, `call`, `night`,
  `table`, `members`, `internal` (the Worker-only paths), `schedule` (the one
  alarm) and `storage` (the tail's schema). Each takes the one `Room` from
  `room.ts`. **What the object remembers only while awake is `room.memory`,
  never a module variable** — objects of one class can share an isolate, and a
  map at module scope would be every group's at once. The frame switch ends
  in a `never`, so a new client frame fails the typecheck rather than
  falling through.

- **`useFreshBuild` takes a FUNCTION, not a boolean.** It is only ever asked
  at the instant a dad comes back to the app, and the answer has to be the
  current one. As a boolean, "his hands are free" had to travel from the
  composer up through a state change and a render, and the frame that took
  was a reload landing on the line he had just sent. The composer writes
  `busy` into a ref during render, the way `useSeen` writes `pinnedNow`.
  `e2e/fresh.spec.ts` is what caught it.

## An effect behind a hidden screen still runs

Home and the conversation are two views of one component, and the stage is
hidden with `display: none` rather than unmounted — so every effect written
for the conversation fires while a dad is standing on home, where it can
neither see nor scroll anything.

- **The divider effect was the one that bit.** It scrolled to "new since you
  were here", and it fired behind home: the scroll went nowhere, the
  once-per-boundary guard was spent, and `pinned` was turned off — so when he
  finally walked in, the view-change effect declined to scroll him and he
  arrived at the OLDEST line of a five-hundred-line backfill, for exactly the
  dad this feature exists for. Anything that measures or moves the list needs
  `view === 'talk'` in it, not just in its dependencies.
- **Keep a socket-driven refetch keyed on the KIND of line that can change
  its answer**, never on the newest line of any kind. `nightPulse` and
  `todoPulse` are that; `/api/todo` was keyed on every line, so five dads
  talking through an evening each spent a round trip per line.

## Fitting the screen (2026-09-16)

- **Home never scrolls, and neither does a sheet that can help it.** Every
  size on home is a `clamp()` on `dvh` — the card's padding, the day and the
  hour, the answers, the door, the menu rows and every gap — so the three
  blocks fit a 667px phone with nothing cut off and still fill a 932px one.
  The multipliers were set against a measured budget (`scrollHeight` against
  `clientHeight` at 390×667, 390×844, 430×932, 1280×800, 1024×600 and 844×390)
  and are tight: the small phone fits with about ten pixels to spare. Change
  one and re-measure; `overflow-y: auto` on `.home` is the safety net, not the
  plan. The dvh sizes are in Tailwind arbitrary values
  (`h-[clamp(2.75rem,6dvh,4rem)]`) where a component is sized by a utility,
  because a utility beats a layered rule.
- **Above 48rem home is two columns**: the card on the left, the door and the
  rows on the right. Three things stacked in one 34rem column cut the last row
  off a 1280×800 laptop with half the screen empty either side.
- **A row is never under 44px** (`2.75rem` is every row's floor), and the day
  and the hour never under 2rem. Below that the fit is the scroll's problem.
- **A grid column is `minmax(0, 1fr)`, never the implicit `auto`.** An auto
  track takes the width of its widest child, and nothing in a menu row or a
  sheet row wraps — so one long row in French on a 360px phone made the whole
  nav, and the questions sheet, wider than the screen. `.menu` and the
  questions grid both say it out loud now, and every label inside a row is
  `min-w-0 truncate` so the WORDS give way rather than the layout. The same
  rule the header has had since M8, in the two places that had not learned it.
- **A row with a count on it is wider than the same row without one.**
  The questions' "what was asked before" fit a 360px phone in French until
  the group had been asked anything, and then it did not: a button never
  wraps, so the row made its grid wider than the sheet and took the form
  above it off the right-hand edge. The grid is `grid-cols-1`
  (`minmax(0, 1fr)`) so a child can never widen its own container, the row's
  WORDS truncate before the count does — the count is the reason anybody
  looks — and the e2e fixture has three days of questions behind it, because
  a group that was never asked anything cannot show this.
- **A sheet's chrome gives way first.** The title and its padding are clamped
  on dvh in `Sheet.tsx`; the content area still scrolls, because a list of
  everyone's week or every question before today can always be taller than a
  phone. What each sheet does to fit: the questions keep only TODAY on the
  first screen and put what was asked before behind one row with the count
  on it (`Questions.tsx`, `prompt-history`, with `prompt-today` as the way
  back); the week puts the weeks behind this one on a tab (`ui/Tabs.tsx`,
  Radix, inside a sheet only — the "no tab strip over the room" rule stands)
  and sits Save beside the last field; settings puts the face beside the name
  with the label sr-only, and folds the creator's word and handover behind
  a control on the "In this room" heading's own row (`room-owning`,
  2026-09-25) — a joined dad's Settings fills the 667px phone to the pixel,
  so for the creator a paragraph, a row, even a sentence of its own put it
  past the bottom, and the suite, signed in as a joined dad, never saw it. Both were measured at 390×667 in both languages, and Settings as
  the creator too.
- **The week says what it is.** One line under the title, and "Everyone, this
  week" over the rows: "The week" on its own was a title a dad had to work
  out, with a form and a list that did not say whose they were.

## The conversation is what a dad typed

- **The room writes no lines** (2026-09-17). It used to narrate itself: every
  RSVP, every check-in, every promise and how it went, every thing put up for
  the night, every seat taken at the table, a name changing, a night being
  set. In a week of five men that was twenty-odd lines the room wrote about
  itself against however many they actually typed — and every one of them had
  a screen of its own already. `say()` is gone, `/announce` is gone, and the
  conversation is messages and media.
- **Where each of them went**, because "we have views for them" is only true
  if it is checked: who is coming is home's card and the night sheet; what is
  up for the evening is the night sheet; the week is the week, with a mark on
  the menu row when his is empty; the night being set or moved is the card and
  the header; who is who is the roster behind the head-count; the table is the
  table, on screen beside the room; the word and the owner are Settings.
- **The lines were doing TWO jobs, and only one of them was news.** The other
  was telling the screens to look again — home read `rsvp`/`item_added` off
  the message list, and the marks read `check_in`/`commitment`/`outcome`.
  That half had to stay, so it is a `stir` frame carrying nothing but which
  kind of thing changed. Take one away and home sits there showing who was
  coming an hour ago.
- **A stir belongs on a WRITE.** One on the GET that reads the night told
  every open phone to read again, and their reads told each other, until
  Chrome started refusing to make requests (`ERR_INSUFFICIENT_RESOURCES`) and
  every fetch in the sheet was cancelled by the next one.
- **A sheet that is open has to keep up now.** The night sheet used to be read
  once and left: a dad with it open watched the others answer in the
  conversation instead, because the room said so in words. It re-reads on the
  stir, which is what makes "the views have it" true rather than nearly true.
- **The push notifications are NOT the conversation** and are untouched: the
  day-before nudge, the table's open, a turn left sitting. A line in the room
  and a phone buzzing in a pocket are different things, and it was always the
  second one that reached a dad who was not looking.
- **`said.ts` and the `meta` column stay**, unreachable for anything new.
  They render a line from an archive written before this, and they are what a
  single line would be rebuilt on if one ever earns its way back.

## Shape of the room

- **The room is the conversation and the call. That is the whole screen.**
  Header, call row, messages, composer — nothing else, at any width. There is
  no tab strip: tabs are a claim that four things matter equally, and here they
  do not. Anything added above the message list has to earn its row by being
  worth the row of conversation it costs.
- **Everything else is behind the one Menu button** in the conversation, and
  on the screen itself on home — split by what each screen is for, see
  **Home**: who's here, Prompts,
  Board, the table, dad night, sign out. Each opens as a `Sheet` — a native
  `<dialog>`, so the focus trap, Escape, the inert background and the backdrop
  come from the platform. Sheets mount on open, so each reads fresh data.
- The Menu carries a mark when something is waiting for **you** — a question
  you have not answered, a week you have not filled in — and the menu itself
  says which, in words ("a question for you", "your week to fill in") rather
  than a dot: a mark says "something", and something is what a man ignores. A mark for something somebody else did would be noise, and a
  number invites you to drive it to zero. `/api/todo` is what the marks read,
  and it is deliberately about the caller and nobody else.
- **The conversation's header is the room's name** (2026-09-23), in the
  display face, with the faces of who is here and the night (`nightShort`:
  "Thu 21:00", a countdown inside 24 hours, "the table's open") small under
  it; then the call and the menu. The name has the whole first line because
  it is the thing that gets cut: "Throwback daddies" did not fit a 390px
  phone beside the faces. The count's words are gone from the screen — the
  faces are the count — but **`connection` is still a button called "2
  here"**, laid over the faces (`absolute -inset-2.5`) rather than wrapped
  round them, because a face used to carry initials, which are text, and
  inside the button they would have become part of the name every spec
  asserts on. Faces carry no text now; the layering stays, because it costs
  nothing and nothing in a face should ever be read as the button's name. On home the header is
  unchanged: the name, then the faces and "2 here" in words.
- **The table stays mounted whether or not it is on screen, once it has been
  opened** — unmounting the iframe restarts a game — and `data-table="open"`
  on `main.room` is what shows
  it. Above 64rem, open means half each and the room widens to 74rem; closed,
  the conversation keeps a 44rem measure, because a chat line 1200px wide puts
  the name at one end and the time at the other. Below 64rem it takes the
  room's place. There is no width toggle: one size, and the way to make the
  game bigger is its own tab.
- e2e helpers: `open(page, 'Prompts')` clicks Menu then the item, scoped to the
  `Rooms` navigation and matching on an **anchored regex**, not an exact name —
  an item with something waiting is named "Board — something waiting", which is
  what a screen reader should hear. `close(page)` clicks the sheet's Close.

## Finding a line

- **The archive was write-only until this existed.** The room backfills five
  hundred lines and D1 keeps every one, so for five men talking for a year
  almost everything they have said was on the disk with no door to it.
  `GET /api/search?q=` is that door, and it reads D1 rather than what is
  loaded — the whole point is that the line is older than the backfill.
- **Only what somebody TYPED.** `chat` and `prompt`, never `system` or
  `table`: the room's own lines are furniture, and fifty of them would bury
  the one line he wanted. Same rule as retraction, and the same reason.
- **LIKE, not FTS5.** A substring is what a man means when he half remembers a
  word, it needs no second table to keep in step with retraction (which
  DELETEs the row, so a line taken back is unfindable for free), and at the
  size of a group of five it is a scan of nothing. `%` and `_` are escaped
  before they reach the pattern — a bare `%` would otherwise return the whole
  archive — and a test pins that. Case-insensitive for ASCII only, which is
  what SQLite gives; an accent has to be typed as it was written.
- **`src/shared/highlight.ts` splits, it never substitutes**, exactly like
  `linkify`: it returns pieces and the renderer builds the `<mark>`, so no
  string a dad typed ever becomes markup, and the needle is matched literally
  rather than compiled as a pattern.
- **A result goes nowhere, on purpose.** The line, who said it and when is the
  whole answer; jumping the conversation to a line from March would mean
  fetching ten thousand lines to arrive at the top of them. A photograph on a
  result shows where it sits and carries no `onOpen` — the viewer holds the
  conversation's pictures, and this one may be older than all of them.

## Who's here

- **Coming and going is not conversation.** `presence` in D1 (migration 0006)
  holds it, the DO writes it with `notePresence`, and it never touches the tail
  or `messages`. In a group of five on phones that switch networks, lines like
  "Marc came in" were most of what the archive contained.
- It is read behind the header's **"3 here"**, which is a button: the roster
  now, then the comings and goings, newest first (`GET /api/presence`, capped
  at 60). The 15s leave grace still applies, so a wifi→LTE hop records nothing.
- The roster itself is no longer in the menu — one place to look, not two.
- **A dad has a name he can change and a face.** Both were fixed at the door,
  and changing a name meant signing out and rejoining — which here means
  arriving as a stranger with none of your history. `PUT /api/me/name` writes
  D1 then tells the room, which re-stamps his open sockets' attachments (the
  roster is built from those, so without it the other four keep the old name
  until he reconnects) and says one line. A face changing is not news and says
  nothing.
- **A face is NOT a `media` row.** One R2 object per dad at
  `faces/<group>/<member>`, overwritten in place, with the key on
  `members.avatar_key`. A photograph posted to the room counts against a shelf
  of ten and gets pruned, and a man's own face must never be thrown away to
  make room for a picture of somebody's barbecue. It also means a group of
  five owns five objects for ever, however often they change them.
- **`avatar_at` is a version, and it lives in the URL.** It rides the roster
  as `RosterEntry.face`, and the client builds `/api/face?member=…&v=…`. That
  is what lets a face be `immutable` for a year and still change the instant a
  dad sets a new one. `private`, because whatever sits in between is not
  entitled to keep a photograph of somebody.
- **Cropped and shrunk in the browser** (`prepareFace`, 320 square, centre
  crop). Unlike a photograph there is NO fallback to the original: a face the
  browser cannot decode is a face this app cannot show, and a twelve-megapixel
  one is not a face.
- **The conversation shows faces, in a FIXED 2rem gutter.** The message row is
  `2rem 7.5rem 1fr auto` — face, name, what he said, the clock — and both of
  the first two tracks are fixed for different reasons. The gutter, because a
  flexible column is exactly what crushed the name to "M…" and made the phone
  layout two rows in the first place. The name, because **every line is its
  own grid**, so `auto` sized each row to its own contents and no two lines of
  the conversation began at the same place.
- **Every cell is placed by hand.** Auto-placement counts children, not
  columns: on a continued line, with no face in the gutter, the words slid one
  column left and were laid out in the 7.5rem meant for a name. `e2e` pins the
  alignment at both widths, because this is the kind of thing that regresses
  without anybody noticing.
- **A face appears once per run**, at the top, like the name. The room's own
  lines start in column 2 — nobody said them, so nothing belongs in the column
  that says who did.
- **Faces come from `hello.members`, not from the message.** `members` is
  everyone in the group; `roster` is who is CONNECTED — and a line said on
  Tuesday by a man who is not here tonight still wants his face beside it. One
  source of truth, so a face set this evening reaches every line he ever
  wrote, and a `member` frame keeps it current without a reload.
- **`Face` looks a dad up itself** (`members.tsx`, 2026-09-24). Room puts
  `members` in a context and `Face` takes only a member id — no `faceOf`,
  no `glassesOf`, no version or pair handed down. Those two were threaded
  through seven components that only passed them on, and the one place a
  face was drawn outside them (a photo just chosen in Settings) was the one
  that went stale. A new screen that draws a face gets it right by default.
  A picture not yet in the room is the `photo` prop, and nothing else is.
- **A dad with no photo is his colour, his glasses and a smile — never an
  empty circle, and no letters** (2026-09-24, reversing "his initials").
  Once every face wore glasses they sat across the letters; a colour with a
  pair and a smile on it reads as a face. The fill is his colour mixed 40%
  into `--bg`, so the ink glasses and smile read in both themes, and the ring
  is the colour at full strength. Telling men apart is the colour, the pair
  and the name beside the face — there is no name ON a face. Two dads can
  share one of the six colours and the default shades, and then the name is
  what settles it; that was accepted when this was chosen.
- **The roster answers the question; the log is behind one more tap.** "In
  and out" is a disclosure button, collapsed by default. Tests that want a
  row from it click `comings` first.
- **The call is read here too.** Who is on it and who is muted used to be a
  row of names under the call buttons; that row is conversation now, and the
  count there is a button into this sheet. A roster pill carries a phone or
  a mic-off icon with the words sr-only, and `data-on-call` for a test.
- **The in-and-out log can be asked again, and a dad who has left cannot**
  (2026-12-30). The log was left out of the retries because it re-reads every
  five seconds, but nothing on the screen said so: a sentence with nothing to
  press reads as the end of it. The button asks now, and the focus lands on the
  row the log hangs from. A profile's 404 was thrown like a dropped connection,
  which offered "Try again" for something that can never come; `fetchProfile`
  answers `gone` instead.

## Dad-night reminders (push)

- **Optional exactly like TURN.** No VAPID secrets, no feature: `/api/push`
  answers 503 and the menu never offers the toggle. `npm run vapid` prints a
  pair; they are Worker secrets in production.
- `src/worker/push.ts` is ported from jaffre — VAPID ES256 JWT and RFC 8291
  aes128gcm on WebCrypto, because the node `web-push` package cannot run on
  Workers. The two apps share no code by design; this crypto is the one thing
  worth not writing twice.
- **Per device and per dad, never per group, never on by default.** One
  `push_subscriptions` row per browser that said yes (migration 0009), keyed
  on the endpoint because that is the push service's own identity for it. Dead
  subscriptions are pruned when the send says 404 or 410 — nothing else ever
  tells us a browser is gone.
- **An endpoint is a URL this Worker will later POST to**, so it must be an
  https address or it is somebody choosing where our server sends its requests.
  Pinned by a test.
- **Chrome does not hand back the host Google documents.** A real subscription
  came back as `jmt17.google.com/fcm/send/…`, not `fcm.googleapis.com`, and the
  allowlist refused it — the switch would not have stayed on for most of the
  dads, silently. Google's hosts are matched by SUFFIX and narrowed by path
  (`/fcm/send/`) instead; the real endpoint is in the test. Do not re-tighten
  this to the documented hostname.
- **Proving it needs a real profile.** Headless Chrome reports notifications
  `denied`; a normal Playwright context is incognito and has no Push API at all.
  `chromium.launchPersistentContext` headed, with notifications granted, can
  subscribe for real — and `registration.getNotifications()` from the page is
  how you see that the worker actually showed one.
- `public/sw.js` does ONE job: show the notification and focus a tab. It caches
  nothing and intercepts no fetch — a room full of other people is not useful
  offline, and a stale shell from a cache is the classic way to ship a bug
  nobody can clear.
- **On an iPhone this only works from the home screen.** Apple's rule, not
  ours; `pushShape()` detects it and the menu says so rather than showing a
  switch that cannot do anything.
- Sent from the `night_start` alarm, once, when the table opens. The standing
  night is still the mechanism; this is a nudge for the man who asked for one.
- **The day-before nudge can be answered from the lock screen** (2026-09-16).
  `dadNightReminder()` puts two actions on the payload, `rsvp-in` and
  `rsvp-out` (`RSVP_ACTIONS`, pinned by a test because `sw.js` matches the
  strings by hand), and the worker answers them with a `PUT /api/rsvp` under
  the app's own cookie, without opening a window. Anything that goes wrong —
  the cookie gone, the network, no night — opens the app instead, where the
  question is still on the card. Android shows the buttons; iOS does not and
  a tap opens the app, which is the fallback everywhere. The worker shows
  only the two actions it knows: an action is a button that runs code in
  there, and the payload does not get to name one.
- **Offered on home, once, when he answers** (2026-09-30). Two weeks in, one
  dad of three had turned reminders on, and the other two had opened the room
  once each: a switch in Settings is found by the man who already comes back.
  The moment a dad says "In" or "Might" is the one where "remind me the day
  before" means something, so home asks then, in the 40px row that normally
  leads into the night sheet (home has no height to give; the row comes back
  when he answers). Once per phone, yes or no, because an offer repeated after
  "not now" is nagging; storage that refuses means never asking. Its e2e stubs
  `/api/push` and `Notification.permission`, since local has no VAPID keys and
  headless Chromium reports notifications `denied` whatever is granted.
- **A reminder that did not save says so** (2026-12-26). The offer on home
  swallowed every error and then marked itself asked, so on a dropped
  connection it vanished exactly as if it had worked and was never shown on
  that phone again. The switch in Settings stayed off without a word.
  `enablePush()` answered only true or false, which put "he said no" and "the
  server fell over" in one bucket; it now has three answers, because the first
  is his choice and must not be shown as a fault. On home the message takes the
  offer's label, in the same 40px row, since the card has about ten pixels
  spare. Home holds the failed state, not the offer: a failed answer about the
  night takes that row for six seconds and unmounts the offer, and the message
  has to survive it.
- **"Something's on" (2026-10-01).** A push used to reach a phone only for
  the night (the day before, the start) and for his own turn at the table.
  Nothing told a dad that the others were there right now, so a call or a game
  started with one man in it and stayed that way. Pushes for every chat
  line were offered and declined; what was chosen was the two moments a dad
  could walk into: the first dad picking up the call (the call goes from
  nobody to somebody — not a second dad joining, not a mute, not his second
  phone) and a dad sitting down at the table (jaffre's `seated`, which it
  sends only for a human arriving after the frame connected, never for the
  table the frame found). It goes to the same subscription as the reminders —
  no second switch on a Settings screen that already fills a 667px phone — so
  the switch's words widened from "when it opens" to "when something's on".
  Everybody subscribed hears it but the dad who started it; a guest nobody
  here knows starts nothing. Then nothing of that kind for 30 minutes per
  room, stamped in the object's `meta` before the first await: every framed
  dad relays the same `seated`, and a call that drops and comes back is one
  invitation. The stamp is storage rather than `room.memory` because an
  eviction between two relays would otherwise push twice. The tests read the
  stamp, since tests have no VAPID keys and send nothing; the exclusion is one
  query (`subscribersExcept`) with a test of its own.

## Small things that turned out to matter

- **New lines follow a dad down only if he was at the bottom.** Scrolling to
  the newest message unconditionally snatches the page out of the hands of
  anyone reading back through the week. `counted` is a ref, not state: only a
  change in the message COUNT does anything, or a dad scrolling would count as
  an arrival and cause the scroll he was trying to escape.
- **"New since you were here" is a divider, not a badge.** `src/web/seen.ts`
  keeps the last `seq` he was looking at, per device and per group, in
  localStorage beside the theme — nothing is sent, because whether a man has
  read a line is his business. (Since 2026-11-02 the mark is sent, to his own
  member row and his own other devices and nobody else's; see "One seen mark
  per dad, not per phone".) A line counts as seen only while he is at the
  bottom with the tab showing. `toRows` takes a `since` and puts at most ONE
  divider before the first line after it, and none at the very top of the
  list: a divider above everything says nothing a fresh list does not. Coming
  back after half an hour hidden re-reads the boundary and lands him on it,
  once per boundary, with the count saying how many are below.
- The tab's own title carries the unseen count. No permission, no prompt, no
  service worker — the one free signal a browser gives.
- **Links are split, never substituted.** `src/shared/linkify.ts` returns parts
  and the renderer builds anchors from them, so no string ever becomes markup;
  http(s) only, so nothing else can become an href. What a link SHOWS is
  `shortLink`: no scheme, no www, forty characters, and the host is never
  cut, because it is the part that says where he is being sent; the full
  address is the anchor's title. Underlined, because the preflight strips
  the browser's underline and axe rightly refused a link told apart by
  colour alone.
- A photo in the list is capped at 16rem tall as well as 20rem wide. Tap
  for the real one.
- **The screen stays awake on a call** (`useWakeLock`). The browser drops the
  lock whenever the tab hides, so it is taken again on the way back.
- **Speaking is worked out locally** (`src/web/speaking.ts`): one AudioContext,
  one analyser per stream, one timer for all of them. Nothing is sent, nothing
  is recorded. It is merged into `peers` at the last moment so a mark going on
  and off never rebuilds a stream object and flickers the tiles.
- **Mute travels over the wire** because a muted man and a quiet one are
  identical from the far end of a peer connection. It rides the `call` frame
  and lives on the socket attachment beside `inCall`, true only while the
  socket is.

## Media

- **A voice note is the point of the composer, not a corner of it.** A dad
  with a child on his hip does not type a paragraph, and the thing he wanted to
  say goes unsaid. With nothing typed the composer offers the microphone; the
  moment he types a letter it offers Send. Never both — four controls on a
  phone row is three.
- `src/web/recorder.ts` owns MediaRecorder. Two minutes and it stops itself,
  under half a second is a thumb and is thrown away, and the track is stopped
  every time rather than held open so the browser's recording indicator goes
  off when he is finished. No two browsers agree on the container — Chrome and
  Firefox give webm/opus, Safari mp4/aac — so the list is tried in order and
  the browser's own default is the fallback. Audio is on the inline allowlist
  for the same reason video is, and a test pins all five types.
- It posts with no caption and no confirmation step: a voice note that has to
  be approved is one more step between the man and the thing he wanted to say.
- **One that did not go up is kept** (2026-12-31). A failed upload said "Try
  again" with nothing left to try: the recording was a local variable, where a
  photo stayed in the pending row. It goes in that row now, only after a
  failure, so the rule above holds. It has its own state (`unsent`), not
  `pending`: a photo dropped during the upload would have been overwritten, and
  starting an edit clears `pending`, which is fine for a photo he can pick again
  and not for words he cannot say twice the same. A send with an attachment also
  clears only what it sent: words typed during the upload used to go with it.
- **Video is on the inline allowlist** (`video/mp4`, `video/webm`,
  `video/quicktime` — what an iPhone calls a .mov). A clip that downloads
  instead of playing is a clip nobody watches, and a container carries no
  script and no origin. **HEIC is deliberately not**: Safari renders it and
  nothing else does, so inlining it would show the picture to the dads on
  iPhones and a broken box to everyone else.
- The cap is **50 MB** (since 2026-12-09), raised from 10 for video: ten
  seconds off a modern phone is fifteen, and the browser cannot shrink what it
  cannot decode. The two shelves still bound the total.
- **The bytes are served by range** (2026-12-15). The route never read `Range`
  and always answered 200 with the whole object. Safari asks for media in
  pieces and expects a 206, for the first frame, for playing and for seeking,
  and a clip can be 50 MB. One range only: several, another unit or a
  malformed header get the whole file, which a server may always answer. The
  size comes from an R2 `head`, spent only when there is a `Range`. The 416
  goes without the immutable cache header, because it is about the request and
  not the file. Route tests cover it; it has not been tried on a real iPhone.
- **A clip goes up with its shape** (2026-12-17). `prepare()` passed anything
  that was not an image straight through, so a clip had no width or height and
  its tile was the video element's own 300×150 until the metadata came, then
  jumped to a tall portrait — the conversation moved under his thumb. The shape
  is read from a detached `<video>` on an object URL (the file itself is never
  touched), with two seconds' patience: an unreadable clip, a zero or a slow
  decoder sends with no shape, as before, and is not a report. Width and height
  attributes with `w-auto h-auto`, which is what holds a photo, do not hold a
  video, so `clipBox.ts` sizes it outright: the ratio, and a width in rem under
  the photo's caps and never past its own pixels. Because `pick()` now waits up
  to two seconds, each pick takes a number and only the newest lands, and
  taking it off, starting an edit or the composer going retires the number.
  Old clips are not backfilled; they look as they did. Proven in Chromium with
  a recorded canvas; not tried on a real iPhone.
- `getUserMedia` asks for echo cancellation, noise suppression and gain control
  by name. Every browser does them by default; a default is not a promise, and
  five men in five kitchens is the case they exist for.

- **A photograph opens IN the app** (`Viewer.tsx`, 2026-09-12). It used to be
  an anchor to the raw file with `target="_blank"`, which from the app on a
  home screen throws a dad out into a browser with no way back but the app
  switcher — for the one thing in here nobody would expect to be hard to look
  at. Radix Dialog, so the focus trap, Escape and the inert background come
  from the same place the sheets get them.
- **The viewer holds every photo in the CONVERSATION**, built from
  `room.messages` rather than fetched: these are the ones he is looking at,
  and moving between them should not depend on the network. Arrows and
  buttons both.
- **Saving tries the share sheet first**, falling back to a download anchor.
  On a phone the share sheet is "Save Image", and it is the only route iOS
  really gives a web page to the camera roll; a downloads folder is not
  somewhere a phone really has. The fetch resolves from cache — the picture is
  on the screen — so the user gesture is still live when `share()` is called.
  A cancelled share is an `AbortError` and is not a failure.
- **An answer that is not ok is never saved** (2026-12-29). `fetch` does not
  reject on a 404 or a 401, so a picture that had gone was saved as its own
  error text under the photo's name: a .jpg that would not open, and nothing on
  the screen to say so. It is `view.failed` now. Not reported to `oops`: a
  picture that is gone is an answer, not a fault.
- **The viewer's ground is solid black and its own palette**, the one place in
  the app that is not on the tokens: a photograph of people is looked at
  against nothing. At 90% the conversation read straight through it. The image
  is `contain`, never `cover` — a picture of somebody's child does not get its
  edges cropped to fill a screen.
- Video and voice notes are NOT in the viewer. A clip has the browser's own
  player with its own full screen and its own save, and a voice note is not
  something to look at. Anything off the inline allowlist already downloads.
- **A man may only hang up what he took.** `mediaFor` scopes an id to the
  GROUP, which is right for serving it and wrong for attaching it: every id in
  the room is already on every client, in its own messages, so one dad could
  put another man's photograph on a line of his own. And because taking a line
  back takes its picture with it, retracting that line deleted the blob and
  the record — the photo then disappeared off the line the man who took it had
  posted, with nothing anywhere to put it back. The sender is compared as well
  as the group, on the way in.

- **Content types are an allowlist, and `image/svg+xml` is not on it.** An
  SVG is a document that can carry script; serving one inline from our own
  origin runs an uploader's code with this app's session. Anything not on the
  list is stored and served as `application/octet-stream`, with
  `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment`.
  Do not "fix" a file that downloads instead of rendering by widening this.

- **Two shelves, and they cannot push each other off.** Ten pictures to a
  room, thirty voice notes; past either, the oldest of THAT kind goes, blob and
  record together. One shelf is what it was until voice notes arrived and a
  chatty week started deleting photographs — the one thing in here nobody would
  ever expect to be thrown away, and two orders of magnitude bigger per object.
  The partition is the stored content type, so anything not on the allowlist is
  `application/octet-stream` and shares the tighter cap with the pictures.
  The cap is still the feature.
- **A photograph can be made to stay** (migration 0016). The cap is still the
  feature, but the thing that falls off the shelf is a photograph of somebody's
  child, and a default is not an absolute. `media.kept` exempts a row from the
  pruner AND from the shelf's count, so keeping one never costs the room the
  next one; `KEPT_PER_GROUP` (20, across both shelves) is what stops a group
  keeping its way to an unbounded bucket, and being full is a 409 a dad is
  told about rather than a switch that quietly does nothing.
- **Any dad may keep anybody's picture**, like the night and the three
  switches — and unlike taking a line back, which is about what a man SAID and
  is his alone. What the room keeps belongs to the five of them.
- **Keeping is not optimistic.** Same rule as retraction, and the same reason:
  a mark that fails costs nothing, but a dad who believes a photo of his child
  is safe when the keep never left the phone has been lied to. The pin appears
  when the room says `kept` — a frame broadcast to every open socket, so two
  dads looking at one picture never disagree about whether it survives — and a
  refusal lands in the composer's status line.
- **Letting one go is not a delete.** It goes back on its shelf as the oldest
  thing there, and the next upload may be the end of it. That is the shelf
  working, not something a dad asked for.
- **"Stays" is not "Save".** The viewer's save puts a copy on the phone and in
  French it is already _Garde-la_; the shelf needed its own words or the two
  read as one thing.
- Images are shrunk in the **browser** (long side 1600, JPEG 0.82) before
  upload. Every failure path falls back to the original file: a large upload
  beats a failed one.
- R2 objects are **never public**. They are served through the Worker behind
  the session check and scoped to the caller's group; an id from another room
  404s. These are photographs of people's children.
- A failed record write deletes its own blob. A blob with no record is
  unreachable and pays rent forever.
- Attachments are hydrated from D1 on backfill, never stored in the DO tail —
  a pruned photo then quietly disappears from its line instead of rendering
  broken forever.
- **A clip in the line is a picture, not a player** (2026-12-10). With the
  browser's controls in the line, a phone keeps every touch on the player to
  itself, the lift included; Radix's long press is a timer the lift stops, so
  a tap on play or pause ran it out and the menu with its marks opened over
  every clip Marc started. A timer of the clip's own (stopped by play, pause,
  seek, a click) was tried first and not trusted: it depends on which events
  iOS lets through. Now the line shows the first frame with a play button
  over it, held like a photo, and a tap hands the clip to the phone's own
  full-screen player (`requestFullscreen`, else iPhone's
  `webkitEnterFullscreen`); coming back pauses it. Where the screen cannot be
  taken it plays in the line, as before. The tile was also blank until
  played: Safari paints no frame from `preload=metadata` without a
  `#t=0.001` on the address. And it had no height cap, so a phone's tall clip
  was a whole screen; it now stops where a photo does.
- **One that did not load can be played again** (2027-01-01). A media element
  whose source failed refuses every `play()` until `load()` is called, and the
  refusal was swallowed: one dropped metadata request left a voice note's play
  button dead until the page was reloaded, with nothing to say why. The press
  now loads it again and plays it, both in the click so the browser still
  counts it as his. The duration probe starts over with it; the speed survives
  because `load()` goes back to `defaultPlaybackRate`, which is his. A load that
  failed before he pressed anything says nothing: a list full of errors he did
  not ask about is noise. A clip waits for the whole screen to be given or
  refused before it gives the tile back, because a failure offline is faster
  than the screen and would otherwise leave him on a black one. Proven in
  Chromium; not tried on a real iPhone.

## Public facing

- **The icons come from one SVG.** `public/icon.svg` is the artwork; `npm run
icons` rasterises the favicon, the 192/512 and the apple-touch-icon from it
  with the Playwright chromium already in the repo. Committed, not built on
  deploy — a deploy should not need a browser.
- `public/manifest.webmanifest` makes "add to home screen" a real app rather
  than a blank square in a browser window, and `robots.txt` plus a `noindex`
  meta keep a private room out of the index.
- **Security headers live in `public/_headers`, not in the Worker.**
  `run_worker_first` covers only `/api`, `/ws` and `/i` (which sets its own),
  so for every other path the
  assets binding answers before the Worker runs at all: a wrapper around
  `env.ASSETS.fetch` never fires. Pinned by an e2e.
- **A scanner's probe is a 404, not the shell** (2026-12-08). Visitors' logs
  showed `/actuator/configprops`, `/config/application.yml`, `/compose.yml`,
  `/index.php.save`, `/build.sh` and the like, each answered by the SPA fallback
  with `index.html` and a 200 — to a scanner, "something is here, keep going".
  The fallback cannot be told apart per path, so those shapes are routed to the
  Worker by `run_worker_first` and refused there before anything else runs.
  The rule syntax is undocumented beyond "`*` for deep matching"; the asset
  router's source (workers-shared `rules-engine.ts`) makes `*` a regex `.*`,
  anchored, case-sensitive, so `/*.yml` reaches any depth and `/*/.*` finds a
  dot-directory anywhere. `/.well-known/` stays with the assets by a `!` rule.
  The matcher lowercases, so a capitalised probe that did reach it would still
  be refused; the router lets those through to the shell, which is harmless.
  `.properties` joined the list on 2026-12-23, when the logs showed
  `/application.properties` (Spring's config file) counted as a page view.
  Whole addresses joined on 2026-12-24, when `/graphql`, `/server-status` and
  `/debug/vars` were counted as page views: the first two have no extension
  and no tree, so `PROBE_PATHS` names them exactly (`/debug/` is a tree).
- `theme-color` is the real `--bg`, light and dark, and `theme.ts` keeps a
  fixed one in step with an explicit choice so a dad who asked for dark does
  not get a white bar above the room.
- **The door carries the language toggle** and nothing else: a francophone
  whose browser says English could not say otherwise until he was inside.
- **The no-script lines say what this is and how to start** (2026-12-22): a
  stranger walk on 2026-12-13 could not tell what the site was, and the old line
  spoke only to a dad who already had a word.

## From the home screen

- **The first paint is index.html's, not React's** (2026-09-29). On a phone
  profile (slow 4G, 4× CPU) the page was blank for 1.7s while a 418 KB bundle
  arrived and ran — half of it react-dom, so there was little to split. Now
  `#shell` in index.html paints the splash's own opening (the accent ground,
  the face, the smile) as soon as the stylesheet lands; its look is in
  `tokens.css` on the palette's tokens, so it is not a sixth place to change
  a hex. `App` takes it down (`shell.ts`) in a LAYOUT effect once the session
  is known, so the door or the splash is on screen in the frame it goes —
  dropping it on mount showed the "…" of a loading session between two blue
  screens. The splash that takes over skips its face's pop, which is already
  there. It catches no pointer, so every other spec would pass under a shell
  that never left; `home.spec` has the one that notices.
- **A home-screen app is not loaded fresh; it is woken.** Nothing is cached
  (the service worker keeps no shell, every asset revalidates), so a cold load
  is always the newest build — but iOS keeps the page alive for days, and a
  dad goes on running last week's build while the room runs this one.
  `useFreshBuild` asks the door for its bundle name (`bundleOf`, pure and
  tested) on every return to the foreground, at most once a minute, and
  reloads when it differs. It holds back while he is busy — a draft, a photo
  chosen, a recording, a call — and remembers the answer so the next return
  reloads without asking again. A cold load is never checked: `pageshow`
  counts only with `persisted`. Covered by `e2e/fresh.spec.ts`.
- **The unreachable screen has a way out** (2026-12-22). The session was asked
  for once, on mount, and a failure left one red sentence. An installed app on
  an iPhone has no reload button, so a dad who opened it in a lift had to kill
  the app. Now a button asks again, and so does the `online` event, once each
  time it fires. No timer: a room of phones polling a house that is down helps
  nobody. The screen stays up while it asks, because "loading" is a bare "…".
  Only the first failure is reported; a dad pressing the button ten times is
  still one fault.
- **An ask that hangs is unreachable after ten seconds** (2026-12-27). Only a
  request that FAILED got that screen. One that hung (weak signal, a captive
  wifi) left the shell's face up with no words for as long as the browser
  cared to wait. The request is not aborted: on a weak signal the answer may
  be a second away, and starting over is slower. So the first answer in is
  taken, from whichever ask, and the rest are ignored; one asked before he
  joined at the door would say "nobody" and put him back out. Claiming a
  `#link=` has no limit, because it is good once: giving up on it could spend
  it for nothing. Slow is not a fault, so the limit itself reports nothing.
- **The keyboard covers the page on iOS; it does not shrink it.** `100dvh` is
  still the whole screen with the keys up, so `main.room` is
  `var(--app-h, 100dvh)` and `useVisualViewport` keeps that at the visual
  viewport's height. Android is told `interactive-widget=resizes-content` in
  the viewport meta instead. Do not go back to a bare `100dvh`.
- **Text fields are 16px, never 15.** Under 16px iOS zooms the page in on
  focus and does not zoom it back. `FIELD` and the composer both say
  `text-base` for that reason; it is not a taste.
- **Send keeps the keyboard.** `onMouseDown` preventDefault on the Send button
  and a refocus after posting — otherwise every line on a phone ends with the
  keyboard folding away. `room.spec.ts` asserts the field is still focused.
- **Nothing bounces and nothing zooms on a double tap.** `overscroll-behavior:
none` on html and body, `contain` on the list and the sheets, and
  `touch-action: manipulation`. Pinch zoom is left alone on purpose. The app
  has one history entry, so there is nothing for an edge-swipe to go back to;
  jaffre's hash navigation inside the frame is the one exception and is its own.
- **A thumb is 44px.** The composer's three controls and its field are `h-11`,
  the header's two icons are `h-10 w-10` on a phone, the in-call row is `md`,
  and the head-count's hit area reaches beyond its line. `prod/screens.spec.ts`
  refuses anything under 28px; the number here is the goal, that is the floor.
- **`e2e/a11y.spec.ts` runs axe over every scene, both themes**, and fails on
  serious or critical. It found the scroll sentinel `div` inside the `ol` on
  its first run; it is an empty hidden `li` now.

## The talk column is flex, not grid rows

The call bar renders only while there IS a call, and with named grid rows the
conversation inherited whichever row was left over — it jumped to the top of
the screen with the empty space underneath it the moment the bar stopped
rendering. Nothing in that column may depend on how many children happen to
exist: `.col-talk` is a flex column and `.lines` takes `flex: 1`.

## CI

- `.github/workflows/ci.yml` runs format, lint, typecheck, the contrast audit,
  the unit suite and the build on every push. No browser, no wrangler dev, no
  credentials: it stays cheap enough to run on everything.
- **`npm run check` is the `ci` job's list in one command** (2026-12-16). On
  2026-12-15 a dependency bump (75a8fe4) moved wrangler without regenerating
  `worker-configuration.d.ts`. The checks run by hand passed, CI's types step
  failed on main and the deploy was skipped until 8642ec0: nothing ran the
  whole list, so the one step was missed. `types:check` compares the file with
  itself before and after `npm run types`, not with git as CI does, because a
  correctly regenerated file that is not committed yet is not stale. CI keeps
  its separate steps, which name the failure.
- `e2e.yml` runs the browser suite after CI goes green on main, nightly, and on
  demand. Split out because it downloads Chromium and boots a Worker.
- **Every green push to main deploys** (decided 2026-09-11, reversing the
  earlier "no deploy job" rule). The `deploy` job in ci.yml runs after the
  `ci` job, in the order the hand-run always had: `migrate:remote`, then
  `deploy`, then a check that the live door names the bundle this build made.
  It does not wait for the browser suite, which runs on the same commit right
  after. Switched by the `DEPLOY_ENABLED` repository variable; needs
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
  `npm run deploy` by hand still works and is how to ship when CI is down.
- A migration now goes live the moment it is merged. The unit suite applying
  it to a fresh D1 is the safety check; a migration that needs a hand on it
  (a backfill, a rename) is a reason to set `DEPLOY_ENABLED` to `false`
  first, run it by hand, and switch back.

## The room on a phone

- **The header is an app bar and must be structurally incapable of
  overflowing.** The name gives way (`min-width: 0` on the left, `flex-shrink:
0` on the actions); `main.room` is `width: 100%` with `overflow-x: clip`.
  Without that an over-long header does not wrap — it makes the whole PAGE
  wider, and the composer ends up half off the right-hand side.
- **A breakpoint cannot be trusted with this.** "Join the call" fits a 390px
  phone and "Embarque dans l'appel" does not; the phone that found it was 430,
  and the guard was written at 26rem. The header's controls are icons below
  48rem in every language, and the structural rules above are what actually
  hold.
- **(Reverted the same day: `viewport-fit=cover` is back — it did nothing for the
  blur and made the questions sheet overflow a small phone, 23px on CI. The
  fix is `--scrim`, below.) No `viewport-fit=cover` (2026-10-28).** It used to put the page under the
  notch and the home indicator, paid back by safe-area padding. iOS 26 then
  started drawing a blur and a scrim over anything under the status bar of an
  installed app (a title at the top of the header, soft and darkened), which
  the page cannot turn off. Left at the default, the system keeps the page
  clear of the clock and the home indicator — the same space the padding gave
  back — and the `env()` padding stays as a no-op for a browser that reports an
  inset anyway. Android is unaffected.
  That alone did not clear it: an installed app with no opinion about its status
  bar still got the translucent one, and iOS 26 blurs and darkens the top of
  the page under that (field reports put the scrim at about 40pt, and say no
  CSS removes it). `apple-mobile-web-app-status-bar-style` was set to `default`,
  the opaque bar, so the page starts below it. iOS reads it only when the app
  is added to the home screen: **remove it and add it again** to see the change.
  Not provable from the simulator or from CI.
  **It changed nothing** (a device screenshot, same day, after re-adding the app:
  the page still started at the safe-area line and the fade, about 80pt from the
  top of the screen, still sat over the room's name, while the icons just below
  it were sharp). The fix that follows the evidence is `--scrim`: 1.25rem of
  extra space above the header, the sheets, the door and the viewer — first only
  where `display-mode: standalone` / `navigator.standalone` said installed, and
  when that did not visibly change anything, as 40% of `env(safe-area-inset-top)`
  so no detection is involved at all. 40% (about 24pt) was on the phone, confirmed by
  the build label (Settings), and the header title was STILL soft while a sheet
  title about 12pt lower was sharp: so 70%. It costs that much of the screen on an iPhone and
  nothing anywhere else; tune it in tokens.css.
  Later the same day: 70% still left the header soft while a sheet title was sharp,
  and the page itself (a document that can scroll) was suspected next, so it is
  locked while the room is up (`html:has(main.room)` overflow hidden). Field
  reports (WebKit bug 317153) say the tag should be LEFT OUT rather than set to
  `default`, so it is gone from index.html; the app must be removed and added
  again to take it, and the account carried across with the pairing code
  (`/api/pair`) first, since a re-added app starts with empty storage.
- **A message on a phone is two rows, not three columns.** Who and when above,
  what he said across the full width. Three columns means a photograph wins and
  the name and the clock are crushed: "Marc-antoine" became "M…". A run from
  the same dad drops the repeated clock as well as the repeated name.

- **The room is a fixed layer** (2026-10-28, from device screenshots after the
  status-bar tag was removed: bar opaque, inset and scrim 0, label `42e3add · 0/0`).
  The room's title was STILL soft on home and in the conversation, and a sheet's
  title, a few points lower, was sharp. What differs is not position but layer:
  a sheet is fixed, the room was the page's own content, and iOS 26 applies its
  top edge softening to the latter. So `main.room` is `position: fixed`, its
  top following `visualViewport.offsetTop` so the keyboard does not strand it.
  Not provable from CI. If it is STILL soft, the next step is to stop (it is the
  system's); do not add another offset.

- **Bar colour** (2026-10-28): with the tag left out and the room fixed, the bar
  turned light blue on the device (sampled from a fixed layer; painting the room
  `--bg` did not change it). `apple-mobile-web-app-status-bar-style: default` is
  back: system black/white bar, and the blur stays cured because it was the
  layer, not the tag. Needs remove and re-add.

- **The blue bars were the first frame** (2026-10-28, solved on the device).
  Safari 26 (and the home-screen app) tint the bars from a fixed element at the
  edge, read once at load. `#shell` was fixed, full-screen, accent: a reload (cached,
  so the shell is up when Safari looks) kept it blue; a slow first visit often
  escaped. Tried and useless: painting the room, 3px edge strips, dropping
  `accent-color`, the shell as a background-image. What worked: `#shell` is
  `position: absolute`. The `default` status-bar tag stays. The splash's ground bleeds
  40px past each edge (a white line showed in light mode) and is placed by its corner.

- **The shelf grew, and got a screen** (2026-10-29). Ten pictures was a
  deliberate cap ("the cap is the feature": a conversation, not an archive), not a
  cost one: ten shrunk photographs is about three megabytes. Forty is a season of
  a room (about twelve); kept goes to a hundred so keeping is still a real answer to
  the shelf. Voice notes stay at thirty. The album is the only way to see what is
  about to fall off: before it, the shelf was only the conversation.

## Proving it in production

`npm run prove` runs `prod/` against **dads.marcportal.com**. It is not in CI
and is not part of `npm run e2e`: it needs the live site and two things that
live only on this machine, and it writes into a real room.

- **It has a room of its own** (2026-09-25): "The Prove Room", slug
  `prove-room`, made with `group:create --remote`. It used to write into the
  room the real dads use, and the word had to be typed on every run as the
  friction that kept it from being run by accident. Its word is `PROD_CODE`
  in the gitignored `.dev.vars`, beside the `OPS_SECRET` the teardown sweeps
  with; `prod/devvars.ts` reads both there, the environment winning. The
  word is a real room's word and lives nowhere else — not in this file, not
  in a default. Losing `.dev.vars` means rotating it:
  `npm run group:create -- --slug prove-room --rotate --remote`, then writing
  the printed word back. The room's name must never start with `prove-`: the
  teardown deletes every ROOM the suite opened by that prefix on the name.
- **A decoration that hangs off its box is not a fault** (2026-09-25).
  `screens.spec` flags anything wider than its box with overflow visible,
  and every face and every pose is: the glasses are wider than the face and
  the badge sits on the corner, on purpose. `aria-hidden` subtrees are
  skipped — nothing in them is read or pressed, and anything that is, is
  not hidden — and only IN-FLOW descendants count: the header's "N here" is
  a hit area laid over the faces at `-inset-2.5`, which `scrollWidth`
  counts and the layout never does.

- It proves the DEPLOYMENT, not the code: the custom domain, the assets binding
  answering before the Worker, the headers that only exist because
  `public/_headers` shipped, the secrets that are only set in production, and a
  D1, an R2 and a Durable Object that are not fakes.
- **It reads the group's state rather than assuming it.** The three room
  switches are the group's to set; a suite that demanded Questions be on would
  fail on a Friday because somebody turned them off. Assert against
  `/api/me`, and `test.skip` what is switched off.
- **Deleting from D1 is only half of a cleanup.** The room serves its backfill
  from the Durable Object's own capped tail, so a line removed from the archive
  goes on appearing for everybody until five hundred more have been said —
  which for five friends is never. The first version of this teardown reported
  itself clean while sixteen test lines sat in the dads' room.
- `POST /api/ops/forget` is the half that reaches the object: archive and tail
  together, matched on a LIKE pattern because the lines it has to reach are the
  ROOM's own and carry no author. Gated on `OPS_SECRET`, which is absent by
  default — without it the route answers 404, and it answers 404 for a wrong
  secret too, so it cannot be found by the shape of its refusal. The pattern is
  bounded at four characters so `%` cannot empty a room by accident.
- **Every dad it invents is named `prove-<what>-<run>`, and everything it SAYS
  carries the same marker** — `note()`, not a hand-written string. The first
  version used `prove-` for names and `prove:` for lines, and four lines
  survived a run that reported itself clean. The run suffix matters: the room's own lines ("X is
  in.") carry NO member id, so they cannot be swept by member — they are
  deleted by a body match on the marker, and without a per-run suffix one run
  reads the last one's announcements.
- It never moves the night. Five people turn up on it.

## Test layout

- **A line's text runs straight into the clock beside it.** `hasText` is a
  substring of the whole row, so a line ending in a digit is completed by the
  time: "a week of this 2" said at 4:22 PM reads as "a week of this 24:22 PM",
  and a match for "a week of this 24" then finds two lines and fails on strict
  mode. It passed every local run and every CI run before four o'clock, which
  is the worst way for a test to be wrong. Numbered lines are zero-padded so
  no line is a prefix of another, and the same care is owed to any needle
  ending in a digit.
- **Two browsers: Chromium for everything, WebKit for the iPhone** (2026-09-24).
  `webkit-iphone` runs only `e2e/safari.spec.ts`, on an iPhone 13 profile, in
  a room of its own (`E2E_SAFARI_GROUP`), so nothing it does lands in a
  Chromium spec's roster; `chromium` ignores that file. The Chrome fake-media
  flags and the mic/camera grant live on the Chromium project — WebKit takes
  neither. The long press there is dispatched pointer events (the half Radix
  listens for), because WebKit has no CDP touch; what iOS itself does — the
  loupe, the callout, the keyboard — no desktop WebKit can prove, and a phone
  still has to. Run one with `--project=webkit-iphone`. **Nor codecs**:
  Playwright's WebKit on Windows and Linux does not carry Safari's (no AAC,
  no H.264), so whether an iPhone plays a Chrome dad's voice note is not a
  question this project can answer, and it asks none — a test that failed
  for the build's reasons would be worse than no test.
- **A fixed `settle()` before an assertion is a race, and a loaded machine
  loses it.** The suite is green run alone and on CI, and drops one or two
  tests in a different file every time when something else is running — a
  browser suite, or another session. Wait for the frame instead: the `until`
  helper polls a predicate and asserts it, counted in TRIES rather than against
  the clock, because `night.test.ts` fakes `Date` and a deadline computed from
  `Date.now()` there never arrives. It lives in `test/helpers.ts` (2026-09-16)
  and every file waits with it now; `settle()` survives only as a drain after
  a socket closes, never before an assertion. Its predicate may read D1,
  because fan-out happens before the archive write and a frame having
  arrived says nothing about the row. Two shapes to keep:
  - **A socket's frames are handled in order, so a negative is proven by a
    sentinel.** "The room said nothing" cannot be waited for, but a frame the
    room WILL answer, sent after the ones it must not, can be — and once it is
    back, the quiet ones have been and gone. `table.test.ts` has `sentinel()`;
    the alarm tests count the open line instead, because a line from the early
    firing would have landed ahead of the real one on the same socket.
  - **`enter()` waits for `hello`** (`arrived()`), so nothing is sent on a
    socket the room has not greeted yet. `tick()` moves the clock a
    millisecond for rows whose order is `created_at`; it spins for ever in a
    file that fakes `Date`, so those files never use it.
- vitest storage is per **file**, not per test. Tests that seed groups call
  `resetTables()` in `beforeEach`; seeded codes are unique by default.
- e2e `global-setup.ts` migrates the local D1, then drops and recreates one
  group **per spec file** with a known code. They cannot share: a roster is
  global to its group, so a dad from another file would show up in a
  "2 here" assertion. Tests within a file that share a group are `serial`.
  On Windows it verifies migrations via `migrations list` because wrangler has
  crashed in teardown after a successful apply.
- DO alarm tests fake only `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`).
  The DO shares the test isolate, so this moves its clock too; faking timers
  wholesale would hang the frame-wait helpers.
- **Alarms must be armed at real-future instants.** Faking `Date` does not move
  workerd's alarm scheduler: an alarm armed at a past real time fires
  immediately, re-arms itself off the faked clock, and spins forever. So
  `test/night.test.ts` derives its schedule from the real clock
  (`upcomingNight()`) and fakes `Date` only at the moment it fires the alarm.
  For the same reason, a helper that waits must never reinstall fake timers —
  that silently resets the system time to now.
- **Pure logic lives outside the component that renders it**, so the worker
  pool can import it without a DOM. `src/shared/tableNote.ts`,
  `src/web/messageGroups.ts`, `src/web/fresh.ts` and
  `src/web/seen.ts` are all there for that reason, and each one is listed in
  `tsconfig.worker.json`. A helper reached for a browser global (`seen.ts` and
  `localStorage`) is the one that will not go — take the global as a
  locally-typed accessor instead, which is also the honest shape, because
  every call already has to survive storage refusing.
- Anything that shells out goes through `scripts/run.ts`, which quotes
  arguments on Windows. `execFileSync` with `shell: true` does not.

## 2026-10-23 — the stranger review

A cold pass with a throwaway room (docs/stranger-review-2026-10-23.md) found:

- **"Go and t…"**: the unseen count sat beside the label and took 60px of the
  160 it had. It is stacked under the words now and the font is capped by
  `7vw`. On desktop the face stood out of the top edge of a column that
  scrolls, and the scroller cut it; the actions block gets top padding there.
- **Code / the word / code**: one name, "the word". Jaffre's lobby text is not
  ours to change from here.
- **Generated word**: ~27 bits (64 x 64 x 900) behind ten tries per ten minutes
  per address. The floor was NOT raised: existing rooms keep what they have,
  and raising it for new rooms is the owner's call.
- **Invite on an empty home** says "Invite the others" and opens the link
  sheet, because the app can never show the word (it is a hash) — the link is
  what it can send.
- **Light first question**: the library is honest about absent or harsh
  fathers; a stranger's first day should not open with one. Skipping exists
  because no first question will suit everybody.
- **The week's roll call** put the reader's own name under "nothing yet"
  while he was looking at the empty form. The scale labels are not doubled on
  screen: the second set is the segments' accessible names, which the rule
  above keeps.
- The door already follows the phone's language (`preferredLang`); the review
  browser was set to English.

## Deleting a room (2026-10-29)

- **Why it exists.** The stranger review asked "can I remove my kids' pictures?"
  and nothing deleted a group: faces and photographs are R2 objects, and no row
  cascades into a bucket. Until this the only answer was wrangler.
- **Order is the design.** Blobs first (`faces/<group>/` and `<group>/`, paged
  by 1000), then D1, then the DO. A failure in the blobs leaves the room whole
  and retryable; the other order would leave pictures of children nobody can
  find again. D1 is one `DELETE FROM groups` — every group table cascades —
  plus `oops`, the one that does not. The DO is told last (`/dissolve`):
  `removed` to every socket, then `deleteAlarm` and `deleteAll`.
- **Armed and by name.** The creator's only (a room with no creator is
  deletable by nobody, as with taking a dad out). The route wants the room's
  name, compared after trim, whitespace squash, NFC and lower case, so a stray
  or replayed request does not end a room. The form sits inside the owning
  fold, which keeps Settings' pixel budget untouched.
- **The other dads hear `removed`.** It is the true word — they are no longer
  in it — and reuses the door they already land on.

## Checking the delete against production (2026-10-29)

- Made a throwaway room on dads.marcportal.com, gave it a face and a kept
  picture, then deleted it through `POST /api/rooms/delete`. A wrong name was
  refused (400) and changed nothing; the right one, typed in lower case, gave 204. After: no `groups`, `members`, `media`, `presence` or `oops` row, both R2
  objects gone, the old cookie got 204 from `/api/me`, and the word got
  `bad_code`. Local agreement was not taken for production's: foreign keys and
  the cascade run on the real D1 too.
- **`wrangler r2 object get` on a key that is not there exits 1 but leaves an
  EMPTY file.** `backup:r2` once counted that as a copy, and on the next run
  would have left it alone as "already on disk". It now treats only a non-empty
  file as a backup and removes the empty one.
- The stranger review's `test-claude` room was not in production any more
  (two groups: the real one and the proving room); no stray members or media.
- The room's own Durable Object storage is not visible from outside, so that
  part rests on `deleteAll()` and the unit test, not on a production probe.

## Quiet hours and a pause (2026-10-29)

- **Asked for by the push channel's own risk**: the only notifications that can
  wake a dad are `night_start`, "something's on" and an event's start, and
  the usual reason people switch push off altogether is that there is no
  in-between. So: an in-between.
- **Modelled on Google Chat (Hangouts Chat before it).** Its snooze (30
  minutes to 8 hours, across all devices) became our pause (1, 8 or 24 hours);
  its scheduled Do Not Disturb (recurring windows) became one daily window;
  its per-conversation mute is the reminder switch itself, since a room has one
  conversation. Not copied: a "moon" status visible to others. A dad going
  quiet is not news, and "Sam has muted us" is what this must not become.
- **Per dad, not per device**, because a snooze follows the man. That is the
  opposite of the subscription (per device) and the cost is one join in
  `notify()`.
- **Dropped, not deferred.** A reminder that lands at seven in the morning for
  a night that was last evening is worse than none, and deferring needs a
  queue the alarm does not have. The hint under the controls says it.
- **The window is read in his zone, not the room's** (the zone his phone
  reported when he set it). Equal ends mean no window; `to` is excluded; a
  window across midnight is the normal case; daylight saving moves the clock
  and not the window. Pinned in `test/quiet.test.ts`.
- **Fails open.** An unreadable zone must not mute a dad for ever.
- **Settings scrolls with push on**, by about 70px: the reminder switch itself
  was already ~25px over a 667px phone and nothing measures it, because
  headless Chromium cannot hold a subscription. The measured state (push off)
  still fits exactly.
- **A time is saved once he has finished typing it (2026-12-30).** A time field
  fires a change for every digit, since its other half already holds a value:
  23:30 typed over 22:00 could save 02:00, and the save disabled the field,
  which took the keyboard away before the second digit. What he types is now a
  draft, sent on leaving the field, 800ms after the last change, or when the
  fold, the leaf or the sheet closes. Saves queue, so an older answer never
  lands on a newer one. The switch and the pauses drop a time still waiting, or
  a late one could switch the window back on. They are not disabled by a time's
  save: pressing one is what leaves the field and starts that save, and the
  press would land on a dead button.

## The two flaky tests, and upkeep (2026-10-29)

- **Glasses fit (`prefs.spec`)** was a real bug, not noise: 3 of 8 sequential
  runs failed locally. The socket log showed the right `member` frame
  arriving in every failing run, a few ms BEFORE the upload's response; the
  effect that clears `You`'s preview ran, and then `pick()` set the preview
  anyway, for good. Fixed in `You.tsx`; pinned by a test that holds the
  response back. (`--repeat-each` against one group shares a dad's name and
  trips other assertions: read only the line that was failing.)
- **Questions sheet 23px over (`fit.spec`)** did not reproduce. All 100
  English questions fit; the group id, and so the pick, is random per run but
  length is not it. The measurement now writes the sheet's blocks, heights and
  text into the failure, so the next occurrence explains itself.
- **Upkeep**: nothing to bump. `@types/node` was held on 22 because CI runs
  Node 22 (26 admits APIs CI lacks), and has since gone to 26 (#15);
  TypeScript 7 waits on
  typescript-eslint's peer range (`>=4.8.4 <6.1.0`, checked today).
  `npm audit --omit=dev` is clean. The shared `cn-*.js` chunk is minified
  past reading without a bundle visualiser; the budget guards its growth.

## A question lasts a week (2026-10-29)

- Marc asked for questions to be weekly, not daily. This reverses PLAN.md's
  "daily prompt" (M4), at his word; PLAN.md keeps its history.
- The smallest change: `prompt_days.day` now holds the week's MONDAY
  (`mondayOfDay`, group's zone). Pick, pinning, "another", "choose", the
  openers-first rule and history all key on `day`, so none of them moved.
  Nothing was migrated: old daily rows stay and read as history.
- Why not a `week` column: a second key beside `day` would let the two
  disagree, and every query would have to pick one.
- On deploy, a room whose pinned question was for a Wednesday gets a new
  one (no Monday row yet). Answers hang on `prompt_id`, so none are lost.
- The names `todaysPrompt` / `TodaysPrompt` and the `q.*` keys were left
  alone; only the strings a dad reads changed ("This week's question").

## A link gets a card (2026-10-30)

- Marc asked that a shared link show its preview ("l'aperçu"), YouTube first
  of all. Every chat app draws one; a bare underlined address was the odd
  one out.
- **The Worker asks, not the phone.** A card drawn from the site directly
  would have every phone in the room fetch from every site anybody pasted,
  which tells that site who looked and when. One fetch from Cloudflare's
  address serves the room for a week; the picture comes through the Worker
  on the same reasoning (`/api/unfurl/image`), streamed, not stored — the
  site holds it and the browser keeps its copy a day.
- **Only a link that is in one of the room's lines.** A session is a dad,
  but a route that fetched any address on his say-so is a fetch-anything
  from the Worker's address. `instr(body, …)` over the group's typed lines,
  with and without the trailing slash a browser adds.
- **The cache is global, not a room's**, and not backed up: a page says the
  same thing to everyone, and a row is re-fetched when it expires. The key
  is a SHA-256 of the address, which is also what the image proxy takes —
  so the proxy can only fetch a picture a preview named.
- **YouTube through oEmbed**, falling back to the watch page's tags: a small
  JSON with the title, the channel and the thumbnail, against half a
  megabyte of HTML that a bot UA may or may not be given.
- **A regex over `<meta>`, not HTMLRewriter**, so the parser is pure and the
  worker pool tests it against hand-written pages; the head is read up to
  `</head>` or 512 KB.
- **Nothing on the line.** The card is asked for when the line is drawn,
  once per address per page load (`cardFor`), and a page with no title gets
  no card — a card saying only "example.com" under a link that says the same
  is the app repeating itself. The first link only, as every chat does.
- Not done: a card in the composer while typing, a card on a search result,
  a creator's switch. None was asked for; each is a row to earn.

## The questions sheet, decluttered (2026-10-30)

- The nightly's "23px over" (`fit.spec`) finally explained itself: a question
  that wraps to four lines at `text-2xl` (132px) over the card's three
  buttons, with the add-your-own form (heading, field, button: 111px) and the
  history row under it. Not a flake: one question in a hundred, and the
  group's pick is random per run.
- Marc: "declutter a bit for the rest". The form is now behind a row like
  the history row (`prompt-add-open`, `PenLine`), mounted only when opened.
  The heading that was added so the field was not mistaken for the answer
  box is the row's own label, so that mistake stays impossible — the box is
  not on the screen at all until he asks for it.
- The first screen is the question card and two rows; a five-line question
  still fits a 667px phone with room to spare. The swap buttons ("Another
  question", "Choose the question") were left as they are: side by side they
  do not fit in French at 390px.

## Back closes the picture, not the app (2026-11-01)

- Marc, on Android: a photo open full screen, the phone's back button, and
  the app closed instead of going back to the chat. The app was one page and
  one history entry — nothing in `src/web` had ever touched `history` beyond
  the two `replaceState`s that strip a link off the address bar — so back had
  nowhere to go but out. The same was true of every sheet.
- `backStack.ts` is the pure half (a fake history drives it in
  `test/backStack.test.ts`), `useBackCloses` binds it to `window.history`.
  Each layer pushes one entry stamped with the number of layers open; a
  popstate closes every layer above that depth, top first, so back over a
  viewer in the album takes the viewer and then the album. Closing by X or
  Escape travels back over the layer's own entry, so from the room one back
  is still the one that leaves, and the stamp lets a reload with a sheet open
  (a fresh build waking a home-screen app) travel back to the base at once.
- The position is tracked where we ASK, not where the popstate lands:
  `history.go` is asynchronous, and two layers unmounting in one commit (sign
  out from Settings, a sheet with the viewer over it) each travel over their
  own entry whichever order React runs their cleanups. The test covers both
  orders.
- Not a route. The URL never changes and home stays a view; the conversation
  itself is still the base, so back from the chat leaves the app as it did.
  Whether the chat should sit over home as a layer is an open question, left
  for Marc.

## Holding a mark says who put it (2026-11-01)

- Marc: "I'd like to be able to see who put the reactions on a message with
  a long click". The names were already in the mark's `title` and accessible
  name, which is nothing on a phone. Now a hold on the mark (`HOLD_MS`, half
  a second) or a right-click opens a small popover of faces and names.
- The hold is the mark's own. The line under it is a Radix context-menu
  trigger whose long press is a 700ms timer started on pointerdown; Radix
  composes its handlers behind a `defaultPrevented` check, so the mark
  prevents its own pointerdown and contextmenu and the line's menu never
  starts. Android also fires a real `contextmenu` at the end of a touch hold;
  the same handler catches it, which is why the popover opens once and the
  selection callout does not. The click that ends a hold is swallowed by the
  mark (`held`), not by the line's `notATap`, which only knows about the menu.
- A finger that moves ten pixels is scrolling; the hold is let go. Focus
  stays on the mark (`onOpenAutoFocus` prevented); Escape or a tap elsewhere
  closes it. Not a dialog, no title: the list IS the answer.

## Sending takes him to the bottom (2026-11-01)

- Marc: "when we type and send we should be at the bottom of the
  conversation". A line arriving follows a dad only if he was already at the
  bottom — right for somebody else's line while he reads back through last
  Thursday, wrong for his own: he typed it, he wants to see it land.
- `seen.sent()` in `useSeen`, called from the composer's `onSend` in `Room`:
  an instant scroll to the end and `pinned` on, so the echo follows when it
  comes back. Not the smooth `toBottom` the "N new" button uses: a smooth
  scroll passes through positions `onScroll` reads as "he scrolled up", which
  would unpin him before his line arrived (the same lesson as the tap-marks
  row). Edits do not go to the bottom; an edit is not a new line.
- **The first E2E run on it failed** (a11y "every scene", prefs "asked in
  the language"): both close a sheet and open the next in the same breath.
  `history.go(-1)` is asynchronous, and the new sheet's `pushState` went on
  top of a back still in flight; Chrome resolved that back to the base, the
  popstate said depth 0, and the new sheet was popped shut. Locally the album
  test had an `expect.poll` on `history.state` between the two, which is why
  it passed. Now a layer opened while a traversal of ours is pending is held
  out of the history (`entered` false) until the landing, then pushed; a press
  of back in that window takes it, which is right. The race is an e2e of its
  own, and it fails on the old code. A reload with a sheet open is also
  pinned: the page goes back to the base in the same document — Chrome keeps
  `pushState` entries same-document across a reload (the one navigation entry
  is `reload`).

## Back from the conversation is home (2026-11-01)

- Marc: "make back go home from the chat, it was like that on iPhone but on
  Android they had a problem". The chat was the base entry, so Android's back
  left the app from it. Now the conversation is the first back layer
  (`useBackCloses(view === 'talk', goHome)` in `Room`), sheets and the viewer
  stack above it, and home is the base. A cold load that opens in the chat
  (`viewMemory`, within twelve hours) pushes its entry at mount, so back from
  there is still home and the second back leaves. Still not a route: the URL
  never changes.

## "@Sam" is Sam (2026-11-01)

- Marc: "add a way to tag a person too, with @". The shape every chat has
  taught: "@" opens the names, the name goes in, and the line shows it in
  his colour.
- **Nothing stored, nothing on the wire.** A mention is the name after an
  "@", found again against the room's members by whoever reads the line
  (`shared/mentions.ts`, pure, tested in the worker pool) — the same stance as
  links: split, never substituted, and the text is what he typed. Longest
  name first ("@Marc Jr" is not Marc), case-insensitive, at word boundaries
  (an email is not a mention). A dad who changes his name is not found under
  the old one, which is right. The departed are still matched for reading
  (the line still names him) and not offered for typing.
- The composer tracks the caret and offers the dads whose name, or a word of
  it, starts with what follows the "@" (`tag-picks`, 44px rows, faces).
  Tap, Enter or Tab puts the name in with a space; Escape puts the list away
  for that "@" and nothing else. Himself is left out.
- **The man named hears it on his phone**, under the sender's name, the line
  cut to 140 characters: the first push in the app that carries what a dad
  typed, because "somebody said your name" without the words would only make
  him open the app to find out what, and the line is his. Same subscription
  as every push, quiet hours kept by `notify()`, and never while he has a
  socket open — a notification over the conversation he is reading is noise.
  The line posts whether or not the push reaches anyone.

## A swipe to the right on a line is a reply (2026-11-01)

- Marc: "WhatsApp has a swipe right on a message to reply with a small
  vibration, could we replicate the same?". The gesture every phone chat has
  taught, on top of the long-press menu's Reply, which stays.
- `swipe.ts` is the gesture with no DOM in it (tested in the worker pool):
  ten pixels decide the direction, sideways follows the thumb to a cap, it
  arms at 56px — the one moment `buzz()` fires, 8ms, nothing on an iPhone —
  and lifting while armed replies. `touch-action: pan-y` on the line is what
  makes it possible: with `manipulation` alone the browser took the touch on
  the first movement and cancelled the pointer. Pointer capture from the
  moment it goes sideways, so the thumb may leave the line.
- The line is moved by an inline `translate` on the one element, not through
  React: a render of five hundred rows per pixel of thumb is a stutter. The
  arrival animation uses `transform`, so the two compose. The slide back is a
  160ms transition in the motion section, nothing under reduced motion.
- Touch only (`pointerType !== 'mouse'`, and only where the pointer is
  coarse): a mouse drag on a line is a man selecting words. Not from a
  player's own controls. The click the lift becomes is swallowed in
  `onClickCapture` beside the long press's.
- Playwright's mouse is a mouse, so the e2e sends real touches through the
  devtools protocol (`Input.dispatchTouchEvent`) in the iPhone context.

## No history on an iPhone, and no tap row (2026-11-01)

- Marc, from his iPhone, right after the swipe went live: "it's not working,
  no reply comes, no keyboard pops. Also disable the swipe to navigate back,
  make sure it's more like an app." Then, once the app had reloaded, "iPhone
  worked" — the swipe itself was fine. What had changed was Safari: with
  history entries to walk, its swipe from the left edge now slid the whole
  screen sideways like a web page going back, and a reply-swipe that started
  near the edge went to it. Before today the app had one entry and Safari
  had nothing to swipe to.
- So the back layers are not made on iOS (`backless` in `useBackCloses`,
  `isIOS()` from `push.ts`). They exist for a back button, and an iPhone has
  none; Android keeps them. Nothing else about the stack changes, and the
  e2e for it runs in Chromium where it is on.
- "Also remove single tap reaction, keep long": the row of six that a tap on
  the words opened on a phone (2026-10) is gone. A tap on the words is
  nothing; the long press is the menu with the marks in it, the swipe is the
  reply, and a mark already on the line still takes a tap. `inView` and the
  `.line-marks` styles went with it. The two e2e built on the row were
  deleted; the long-press test now proves a tap on the words does nothing,
  the "menu unmounted under a finger" test proves the next tap lands on a
  mark, and the Safari spec marks through the menu.

## The front camera and the back one (2026-11-01)

- Marc: on a phone a dad wants to show the room what is in front of him, not
  his face. `switchCamera()` in `useCall` opens the other lens with
  `facingMode: { ideal }` (never `exact`: a laptop's one webcam faces
  nothing as far as the constraint knows) and puts the new track on every
  link with `sender.replaceTrack`. That keeps the sender and its m-line, so
  there is no fresh offer and no tile flickers — removing one track and
  adding another, the way the camera toggle does, would renegotiate. The old
  track is stopped and swapped for the new inside the SAME local
  `MediaStream`, so connections opened later find it there; the self tile
  is handed the stream again on each swap (`swaps`) rather than trusted to
  follow a track change inside it, which not every engine promises.
- A lens that will not open (refused, only one) leaves the old picture where
  it was. A phone that cannot hold two cameras open says `NotReadableError`:
  then the old one is stopped first, and if the other still will not open the
  first is opened again; if nothing opens, the camera is off, said the way
  the button says it.
- The button shows only with the camera on and either more than one
  `videoinput` (counted after the camera is granted, when browsers list them
  honestly) or a coarse pointer. Only his own front camera is mirrored — a
  back camera mirrored shows writing backwards — and nobody else's tile ever.
- The e2e runs the switching dad in the iPhone context: switch appears, the
  facing flips, the local track is a different one, his preview is still
  playing, the other dad still sees his tile, and the count never moves.
  Chrome's fake camera may ignore `facingMode`; that is fine, the test is
  about the call surviving the swap, not about which lens.

## Hanging up is red, and the header's phone hangs up (2026-11-01)

- Marc asked for the leave button to read as a hang-up. `look="danger"` was an
  outline used in eleven places, so the smaller diff was a new kit look,
  `dangerFilled` (`bg-danger text-paper`), rather than turning `danger`
  filled. The pair paper-on-danger was already in the contrast audit for the
  armed destructive row; its label now names the hang-up too. A circle on a
  phone, where the word is screen-reader only.
- On the call, the conversation header's phone was a chip that opened who's
  here. It is now the way out: red, `PhoneOff`, the count beside it,
  `call-hangup`. Home's chip is unchanged — it takes him to the conversation
  where the call is; home never hangs up.
- Its name is "Leave — 2 on the call", not a bare `aria-label` of "Leave":
  axe failed the latter as `label-content-name-mismatch` (WCAG 2.5.3), the
  "2" a sighted dad reads being missing from the name. The chip it replaced
  was already built that way.
- Two buttons are called "Leave" while he is on a call, so the call spec's
  existing clicks are scoped to the call bar. The a11y suite gained an "on a
  call" scene with the camera on.

## The composer grows, keeps his draft, and shows a keyboard where it is (2026-11-01)

- Marc chose a field that grows over a fixed one-line input. `#say` is a
  `<textarea rows=1>` that grows from one line (44px, as before) to five
  (`MAX_LINES`), then scrolls. Measured from `scrollHeight` on every change,
  height set to auto first so it shrinks again; `field-sizing: content` alone
  was not used because Safari does not have it. `.composer` is
  `align-items: end`, so attach and Send stay beside the line being typed.
- **Enter still sends**, on a laptop and from a phone keyboard's Send key
  (which arrives as an Enter keydown); Shift+Enter is the new line. Enter goes
  through `form.requestSubmit()`, so `onSubmit` is still the one way a line
  leaves, and `submit` now refuses while `sending` — implicit submission used
  to respect the greyed Send button, Enter on a textarea does not. An IME's
  Enter (`isComposing`) is choosing a word, not sending. With the tag picks
  open, Enter, Tab and Escape keep their meaning. Considered: Enter as a new
  line on a phone (WhatsApp's way); rejected because Marc asked for Enter to
  send everywhere and the Send key already says so (`enterKeyHint`).
- The break he typed is the break everybody reads: `.line .body` is
  `pre-wrap`. A quote and a link card sit inside the body and are `normal` —
  a quote is cut to one line, and a page's description does not get to bring
  its own line breaks into the room. The server's trim takes leading and
  trailing newlines; `MAX_MESSAGE_LENGTH` is unchanged.
- **The draft is his** (Marc chose this): `drafts.ts`, `dads.draft.<group>`,
  read as the composer's first state, written 300ms after he stops typing,
  written as nothing AT ONCE on send (a reload a moment after sending must
  not bring the line back), flushed on unmount. Only his own typing writes
  it — a name picked, an emoji, a keystroke — so an edit, which borrows the
  field for the line's words, never overwrites it; when the edit ends, sent
  or cancelled, the field gets the draft back instead of being emptied. The
  draft still counts as "busy" for `useFreshBuild`: a reload would keep the
  words now, but not the keyboard or the caret.
- **The tag picker is a listbox the field points at, and the field is still a
  textbox.** It used to carry `aria-expanded`, which a textbox may not, and a
  textarea may not be a combobox. Now `aria-autocomplete="list"`,
  `aria-controls`, and `aria-activedescendant` on the highlighted
  `tag-pick-<member>`. axe never saw it open; `a11y.spec` scans "tagging a
  dad" now (the dark run only: in the light run the room's one dad has nobody
  to tag).
- **A keyboard can see it is in the composer.** The field wears no outline
  (it is a hole in the pill), so the pill wears the app's ring for it:
  `.composer:has(#say:focus-visible)`. The brief said `:focus-visible` alone
  would keep a tapping thumb ringless; it does not — a text field matches
  `:focus-visible` on every focus, a tap included — so the rule is under
  `@media (pointer: fine)`. Only the field: attach and Send have their own.
- `ComposerHandle.blur()` exists for a tap in the conversation to put the
  keyboard away.
- Pinned by `test/drafts.test.ts` and, in `room.spec`, "a line can be more
  than one line" (both screens read the break; the field grows, caps at five
  lines and comes back to one), "a keyboard can see the composer" (ring on
  Tab, none on an iPhone tap), "a half-typed line is still there after a
  reload" (and after an edit, and gone once sent); the tagging test checks
  `aria-activedescendant` and the absence of `aria-expanded`.

## A line by keyboard, and its menu (2026-11-01)

- Part of the pass Marc asked for on reading the room with a keyboard, a
  screen reader or a thumb. Lines were not focusable at all: the menu (marks,
  reply, edit, copy, keep, take back) was a right click or a long press, and
  nothing else.
- The list is one Tab stop and the lines a roving focus: `ol.lines` takes the
  Tab and hands it to the newest chat or prompt line; the arrows, Home and End
  move between typed lines (day dividers and the room's own lines are
  skipped); Enter, Space, Shift+F10 and the menu key open the line's menu by
  dispatching a `contextmenu` at the line's left edge, which is what Radix
  already listens to, so it anchors there. Chrome only makes a `contextmenu`
  out of Shift+F10 when the operating system does (not through the devtools
  protocol), so those two keys are handled too; prevented, they do not open
  it twice. Escape and Radix hand the focus back to the line. Tab from a line
  leaves the list (`beyond`, the first reachable thing after it) rather than
  walking every mark and link in five hundred lines; Shift+Tab goes to the
  last thing before it.
- A press is not a Tab: a click on a gap in the list focuses the list, and
  moving him to the newest line for that scrolled away from what he clicked,
  so a mousedown marks the focus as a press (`pointing`).
- **On a phone, a tap in the list now moves no focus** (mousedown prevented
  under `pointer: coarse`, except on a player or a field). With focusable
  lines, WebKit hands the focus of a tapped button that does not take it (a
  mark, the photo) to the nearest focusable ancestor — the line — and the
  keyboard went down under a thumb that only meant to mark.
- The ring is inside the line (`outline-offset: -2px`): it has no side
  padding, and outside it the ring was cut at the room's edge.
- Tests: e2e "a keyboard reaches a line, and its menu" (focus, arrows, End,
  Enter, Escape back to the line, Shift+F10, Reply from the menu, Tab out);
  an axe scene "a line, from the keyboard". Measured at 390px in French with
  a long name: no sideways scroll, the focused line's ring inside the screen
  (12px to 378px), the log 1px by 1px, the name's button 32px tall.

## New lines are read aloud (2026-11-01)

- New lines were silent to a screen reader. Now an sr-only polite
  `role="log"` in `Room` holds the last five arrivals, one `<p>` each, so
  each is read once and none interrupts. The words are `announce.ts` (pure,
  `test/announce.test.ts`): "Sam: the words", cut to 200 characters, a
  picture, a clip, a voice note or a file said in the reader's language, the
  quote of a reply left out (it buries the news).
- Fed by `Lines` from the same `settled` boundary the easing uses, so the
  backfill is never read; a `heard` seq so a rebuilt row list (a mark, an
  edit) does not read a line twice; never his own; only while
  `view === 'talk'` — lines that arrive on home are passed over, not saved
  up for later.
- Tests: e2e "a screen reader hears a line arrive" (his own line first as
  the sentinel; exactly one child, so nothing of the shared room's backfill).

## A picture says who sent it (2026-11-01)

- The alt text and the photo button's name were the file name, so a screen
  reader read "IMG underscore 1234 dot jpg". Now they are the album's and the
  viewer title's words, "A photo from Sam" (`view.title`), on the line and in
  the viewer; a clip is "A video from Sam". A search result has no sender
  passed and keeps the file name. `<time>` on a line carries `dateTime`.
- The viewer test told its two photos apart by alt; it now uses `src`.
- Tests: e2e "a picture is named for the man who sent it" (alt on the other
  dad's line, the log's "a photo", the viewer's alt).
- 2026-12-22: a voice note was the one attachment left unnamed — every play
  button said "Play the voice note", so a room with several read as a row of
  identical buttons. `VoiceNote` takes `from` and says "Play the voice note
  from Sam" / "Pause the voice note from Sam"; the old keys stay for no sender.
  Pinned in the press test in `room.spec.ts`.

## A name on a line is his profile (2026-11-01)

- Marc chose it: the name (at the top of a run) or the face on a line opens
  that dad's profile — "who is in it" opened on him (`profileOf` in `Room`,
  `start` on `Here`); back from it is the roster, Close is the room. The
  header, the call bar and any later open start on the roster again
  (`profileOf` is cleared whenever another sheet or none is opened).
- The name is `.who` itself as a `<button>`, so the column's ellipsis and
  width still apply and it looks as it did; `justify-self: start` so the
  empty space beside a short name is not a button, and `-my-1 py-1 min-h-7`
  so the hit area reaches past the short row without moving it (inside the
  conversation, so under 44px is allowed; 28px keeps `prod/screens` happy).
  Its accessible name is "Sam profile" (`line.profile_of`); the face button
  says the same.
- Only for a dad still in the room: a departed dad's profile is a 404, so
  his name stays text. Not on the room's own lines.
- A long press on the name still opens the line's menu (it bubbles to the
  trigger, like the photo), and its lift is swallowed the same way.
- Tests: e2e "a name on a line opens his profile" (name, face, header still
  the roster) and the phone variant below.

## A tap on the conversation puts the keyboard away (2026-11-01)

- Marc chose it: on a phone with the field focused, a tap in the
  conversation that lands on nothing (not a link, photo, button, mark, name
  or a selection) blurs the field so the keyboard goes down and he can read.
  iOS keeps the keyboard up for a tap on plain text; and with the list no
  longer taking focus from a tap (above) Android would too.
- In the ol's `onClick`, which the swallowed lift of a long press or a swipe
  never reaches (the line stops it in the capture phase). The field's own
  `blur()` (by `#say`, so it survives the composer becoming a textarea); the
  draft stays.
- Tests: e2e "on a phone, a name opens his profile and a tap on nothing puts
  the keyboard away" (iPhone context: field focused, tap the words, not
  focused; a second tap opens nothing and the name's tap after it reaches
  the profile).

## The viewer swipes, closes downwards and zooms (2026-11-02)

- Marc asked for the gestures every phone's photo viewer has. The viewer's
  own comment promised "a swipe or an arrow away" and there was no swipe; on
  a phone a picture was reached by a tap and left only by the X (or back on
  Android).
- `viewerGestures.ts` is the gesture with no DOM in it, the shape of
  `swipe.ts`: the first ten pixels decide sideways or vertical, nothing
  commits until the lift. Sideways past a third of the width, or a flick
  (over 0.5px/ms and at least 30px, speed measured over 30ms windows and
  nought if the finger had stopped 100ms before lifting), moves on; under
  that it springs back; at the first or last picture the finger meets the
  iOS-style rubber band. Down past 100px, or a flick, closes; the black,
  the header and the foot fade with the distance (never all the way); up
  is resistance and back.
- Two fingers zoom about their midpoint, the point of the picture between
  them staying between them, 1× to 4×; a pinch may go to 0.6× while the
  fingers are on and snaps to 1× when they lift. Zoomed, one finger pans
  inside bounds (an edge never comes inside the stage) and the two swipes
  are off; the last finger of a pinch carries on as a pan and never counts
  as the first half of a double tap. A double tap toggles 2.5× at the tap.
- The stage (the middle row) is `touch-action: none`, so the page neither
  scrolls nor pinch-zooms under it; the header and foot sit outside it and
  above it, so their buttons never start a gesture. Pointer events with
  capture. A mouse keeps the buttons and the arrows; it may double-click to
  zoom and drag a zoomed picture, which there is no other way to see.
- The neighbours are ON the track, a screen and a 1rem gap either side, so a
  swipe pulls the next picture in rather than a gap. Each frame is keyed on
  its media id: when the slide ends (`transitionend` on the track's
  `translate`) `onMove` changes `at`, and the picture that slid in is the
  same element now in the middle — nothing reloads. The track is put back
  at nought in a LAYOUT effect on `at`, before the paint; a plain effect
  showed the old picture for a frame. A finger down mid-slide finishes it.
  `at`/`shots` stay the source of truth; the buttons and arrows move
  without a slide.
- Painted by hand on the one element (`translate` and `scale`, never
  `transform`), as the reply swipe is; React state per pixel is a stutter.
  Every spring is a CSS transition left to the stylesheet (inline
  `transition: none` while the finger is on), never a JS timer, so the
  reduced-motion rule shortens them all; a 1ms transition still ends.
- Considered and not done: animating the old picture out on a key change
  (the brief's fallback) — the track with neighbours is what a phone does and
  needed no timers. Swiping down to close with an exit animation: it closes
  on the lift, as the X does.
- Tests: `test/viewerGestures.test.ts` (axis, commit thresholds and flicks,
  rubber band at the ends, close and fade, pinch about the midpoint, zoom
  clamp, pan bounds, the double tap, taps). E2E "on a phone, a photo swipes
  to the next, zooms in two fingers, and swipes down to close" (iPhone
  context, CDP touches: left is the next picture by `src`, right the one
  before, a pinch grows `scale`, a drag down while zoomed pans and does not
  close or move on, double taps 1× ↔ 2.5×, down at rest closes onto the
  conversation). Two real icons, since a 1px picture has nowhere to pan.

## Hold the microphone to talk (2026-11-02)

- Marc asked for the convention every phone chat has: hold the microphone,
  talk, lift to send; slide left to throw it away. A tap used to be the only
  way, and it took two more presses (the square, or the X) to finish.
- `holdToTalk.ts` is the gesture with no DOM in it (tested in the worker
  pool): down, then `HOLD_MS` (150) later a hold — the recording starts and
  the phone buzzes; the finger may wander; `CANCEL_PX` (80) left of where it
  went down arms the cancel with a second buzz, and the X on the row grows
  and reddens with `--slide` on the way (as the swipe's `--swipe`); lifting
  armed throws it away, lifting anywhere else sends at once through the same
  `sendVoice`. Under half a second is still discarded by the recorder.
- **A tap is still a tap**: shorter than the hold, nothing starts until its
  CLICK, which opens the hands-free row with its two buttons, for a man with
  one hand on a child. Starting it on the lift was rejected: the row swaps
  under the finger, and the click that follows could land on the new Send.
  A keyboard's Enter or Space is a click with no pointer before it and does
  the same. After a hold the click the lift becomes is swallowed (`spent`);
  if it never comes, the next press clears it.
- **The microphone is one keyed button through the whole hold.** It used to
  be inside the row that recording replaces, and a button that unmounts takes
  its captured pointer with it: the lift never arrived. It now sits outside
  that row (`key="mic"`), the row changing round it.
- **The permission prompt takes the pointer** the first time (a
  `pointercancel`), and lifting while the microphone is still being asked for
  is the same moment: the recording is kept and the row becomes the
  hands-free one. The recorder also learned to put the microphone back down
  if a stop or cancel came while it was being asked for — before, a quick
  lift would have left it recording into a row nobody could see — and not to
  wait for ever on a recorder that had already stopped itself at two minutes
  (or throw on its timer by stopping it twice).
- **iOS and the gesture**: the recording starts from the hold's timer, not on
  pointerdown. No browser asks for a user gesture to open the microphone
  (WebKit gates `AudioContext` and autoplay on one, not `getUserMedia`; both
  only need a visible, focused page), so a timer does not break anything; the
  Safari spec was run. Opening the stream on pointerdown and keeping audio
  only after the hold was considered and rejected: a thumb that brushed the
  button would switch the microphone and its indicator on.
- The mic stands up (1.25×) in the room's colour while held and turns red
  once letting go would throw the note away — utilities with `!`, because a
  thumb left on a phone keeps the plain look's hover colours. `touch-none`
  so sliding is not a scroll, no callout, and the context menu a held finger
  makes on Android is prevented.
- **Playback speed**: the player has a small 1× → 1.5× → 2× button, its
  accessible name "Speed 1.5×" ("Vitesse 1,5×"). The speed belongs to the
  phone (`voiceRate.ts`, `dads.voice.rate`, guarded storage), and every
  player on the screen follows a change (`useSyncExternalStore`); both
  `playbackRate` and `defaultPlaybackRate` are set, because loading a source
  resets the first. The clock now has its own `voice-clock`, since the note's
  text includes the speed.
- Tests: `test/holdToTalk.test.ts` (the machine, the slide, the speed
  helper); e2e "on a phone, holding the microphone talks and lifting sends
  it" (CDP touches; on both screens), "on a phone, sliding left off the
  microphone throws the note away" (a text line as the sentinel), "on a
  phone, a tap on the microphone records hands-free", "a voice note plays
  faster, and the phone remembers how fast" (`playbackRate`, through a
  reload); "a dad says it instead of typing it" is unchanged but for the
  clock. `a11y.spec` scans a voice note, the hands-free row and the held row.

## A way down from far up (2026-11-02)

- Marc asked: far up the week with nothing new below, there was no way back
  but thumbing. The "N new" pill only appeared when something had arrived.
- One button (`to-bottom`), two looks, decided by `jumpLook` (`src/web/jump.ts`,
  pure): not pinned with something unseen is today's primary pill, wording and
  `plural()` unchanged; nothing unseen and MORE than a screen above the bottom
  (`scrollHeight - scrollTop - clientHeight > clientHeight`) is a bare round
  44px arrow, `look="plain"` so its border makes it findable, named "Newest" /
  "Les plus récentes". Within a screen of the bottom there is nothing: a flick
  does that job and a button would sit on the conversation. It sits in flow
  where the pill sat, between the list and the status line, so it cannot cover
  the composer or the last line's marks.
- `farUp` is read in `onScroll`, and re-read in the rows' `stick` (the
  ResizeObserver that keeps a pinned dad at the bottom, which already fires
  when a row grows, arrives or a picture loads) and in `keepBottom` (the
  keyboard changes the list's height, which is what "far" is measured in,
  without necessarily scrolling it). No observer of its own was needed.
- **The smooth ride down used to bring the button back.** `toBottom` pins and
  scrolls smoothly, and every position on the way reads as "he is up the
  list", so `onScroll` unpinned him and the pill (now the arrow too) flickered
  back for the length of the ride. While `descending`, a scroll that went DOWN
  is the ride and changes nothing; one that went up is his thumb and ends it;
  reaching the bottom ends it. Under reduced motion the scroll is a jump.
- Tests: `test/jump.test.ts`; e2e "a way back down from far up" (iPhone 13
  context, 390px: 25 lines, top shows the arrow named "Newest" above the
  composer and at least 44px wide; 100px from the bottom shows nothing; a
  press reaches the bottom and the arrow goes; far up again, the other dad's
  line turns the same button into "1 new"); an axe scene "the way down" in
  `a11y.spec.ts` at 390×667, lines of three rows so twenty of them are more
  than two screens.

## A dot on the icon when the app is closed (2026-11-02)

- Marc asked for the home-screen badge while the app is not running. The app
  already sets the count with `setAppBadge(unseen)` while it runs; a closed
  app only hears a push.
- `public/sw.js`'s `push` handler, after the notification is shown (or failed
  to be), calls `navigator.setAppBadge()` with NO count: the worker does not
  know how many lines are unread, and pushes are not lines anyway (the night,
  the table, the call, events). An unnumbered badge is a dot that says
  "something". `notificationclick` clears it first, whichever button — an
  RSVP answered from the lock screen is having looked at it.
- The brief said `self.registration.setAppBadge`; the Badging API is on the
  worker's `navigator` (WorkerNavigator), not the registration, so that is
  what is called. Every call is guarded (absent function) and its promise
  caught, inside a try: the worker must never throw. iOS 16.4+ home-screen
  apps with notifications allowed, and Android, show it.
- **The app replaces the dot with the truth when it opens.** `useSeen`'s badge
  effect runs on the first render (its dependency is `unseen`, which is 0
  until the backfill), so a cold open clears it and sets the real count once
  there is one.
- Tests: `test/sw.test.ts` imports the script against a stubbed `self` and
  calls its listeners (push sets an unnumbered badge, even when the
  notification fails; a click clears it and still focuses the app; a browser
  without the API, or one that refuses or throws, is not a fault). A real push
  event cannot be sent from a page, so there is no e2e for the worker. e2e
  "the icon carries the true count, and opening on nothing new clears it"
  (`home.spec.ts`) stubs the Badging API to a log: a line on home sets 1, going
  in clears, a cold open on home clears and sets nothing until the next line
  (the sentinel) sets 1.

## The words can be bigger (2026-11-01)

- Marc asked: a dad with older eyes can make the words bigger. A home-screen
  web app ignores the phone's own text size setting, so a setting of our own
  is the only way he gets it.
- Three sizes, per device (`dads.text` in localStorage, like the theme):
  normal, large (112.5%) and larger (125%), set on the ROOT
  (`:root[data-text]` in tokens.css), so everything in `rem` grows — the
  conversation, the sheets, the composer, the rows and the 44px controls,
  which grow with it. The pre-paint script in `index.html` stamps it with the
  theme and the language, so the first frame is already the size; `useTextSize`
  (`textSize.ts`) keeps it in step; the pure parse is `textSizeValue.ts`
  (anything unknown is normal). The body's `font-size: 16px` was the one
  piece of text sized in px; it is `1rem` now.
- The control is one segmented control under the theme (`text-size`): three
  A's of rising size, each segment's word ("Normal / Large / Larger",
  "Normale / Grande / Plus grande") sr-only and in its title. The words
  themselves did not fit beside "Taille du texte" at 390px. The A's are in
  px on purpose: they picture the step, and grown with the words they would
  not.
- **Settings still fits 667px at the normal size**, as a joined dad and as
  the creator, in both languages. The new row cost 63px and Settings had
  none: the device rows (`Row` in `Toggles.tsx`) lost their 6px padding top
  and bottom (the 50px track already sets the row; the clamp still sets it on
  a taller phone), and the invite and "another device" rows went from
  `py-2.5` to `py-2`. Measured: 601 of 601px, both languages. At the larger
  sizes Settings scrolls (665 and 738 of ~590px), which is a sheet doing its
  job. Rejected: merging the theme and the text size into one row ("Display"),
  which lost the visible label and did not fit in French; and putting the
  language beside the section's heading, which took its label away.
- **Home fits at `larger`** on 390×667 with nothing changed: its sizes are
  clamps on `dvh` and the rem floors still fit. Its three-step row (a room of
  one) cut every step to a stub there ("Les jo…"), so a step's words now take
  two lines before an ellipsis, inside the button's fixed height.
- **The door scrolls down at every size** — 110px at normal on 390×667,
  304px at larger, measured — because it says what the app is before it asks.
  The brief said it should not scroll at `larger`; it never fitted at normal,
  so the test asserts what can hold: nothing sideways, and the corner's
  language switch, which grows with the words, clear of "dads" (it came down
  over the end of the name; the name's row drops 1.5rem when `data-text` is
  set).
- The room at 390px in French at `larger`: the line grid, a long name, the
  header, a reply's quote and a link's card all stay inside the screen. The
  composer's hint wrapped onto a second line the one-line field does not
  show; `#say::placeholder` is one line now, cut short.
- **`prefers-contrast: more`** was a one-rule win, so it is in: `--muted`
  becomes 80% of the way to ink and `--border` becomes `--border-strong`, in
  one rule for `:root` and `:root[data-theme]`, after the override blocks. It
  is made of the audited tokens, so it can only move a pair further apart;
  the contrast audit does not parse it and does not need to.
- Tests: `test/textSize.test.ts` (the three values; anything else is normal;
  nothing stamped at normal). e2e `prefs.spec` "a dad makes the words bigger,
  and they stay bigger" (Larger stamps `data-text`, the root is 20px, a line
  grows, it survives a reload, Normal takes it off and the root is 16px) and
  "a phone that asks for more contrast gets firmer lines and quiet words"
  (both themes and the explicit dark). `fit.spec` "the door fits the width of
  the small phone at the largest text size", "home fits the small phone at
  the largest text size" and "the room fits 390px in French at the largest
  text size" (no sideways scroll, nothing past either edge). The existing
  Settings fit tests hold at normal.

## Settings is four rows, each a leaf (2026-11-02)

- Marc: "arrange settings differently so it's less cluttered". Settings was
  one long sheet in three sections — him, the room, this device — tuned to
  fill a 667px phone to the pixel, with folds inside it (`look-open`,
  `features-open`, `room-owning`) to get there; the text size's row (the day
  before) had used the last of it.
- Now the first screen is a short list in the menu's shape (one grouped
  list, 64px rows with a chevron): him (his face and name, his pair and his
  colour in words under it), "Invite a dad" (the one action, in the accent,
  same id and same sheet as before), the room (its name; under it which of
  the three are on, or "Opened by Sam" for a dad who did not open it), and
  "On this device" ("EN · Dark · Large text · Reminders on" — only what was
  CHOSEN beyond the language, because a summary that spells out every
  default is the clutter it replaced). The quiet sign-out line stays on the
  first screen. The summaries are pure (`shared/settingsSummary.ts`); the
  device row reads the theme and the text size off `<html>`, where the leaf
  has just stamped them, rather than keeping a second copy of either.
- Each row opens a leaf in the same sheet, the way a name in "Who's here"
  opens a profile: `ui/Leaf.tsx` (the way back, "Settings", first and
  focused; then the leaf's h2). Back to the list puts the focus on the row he
  left by. `Profile.tsx` was left as it is. The leaf is a back layer
  (`useBackCloses`), so Android's back returns to the list and only then
  closes the sheet; on an iPhone there are no layers, as decided on
  2026-11-01.
- Him: the `look-open` fold went; the leaf IS the fold. The room: the
  `features-open` fold went and the switches are flat under "What this room
  has on"; the creator's word / hand over / take out / delete stay folded
  behind `room-owning` — four forms with a paragraph each are a long way to
  scroll past for a creator who came to flip a switch. The device: the rows
  as they were, then "Use on another device" (`settings-link`). No control
  does anything different; only where it lives changed.
- Measured at 390×667, normal text: the list is four 64px rows and the
  sign-out line, about 320px of a 601px sheet. The device leaf is 298 of
  601px as a joined dad and as the creator, in English and in French
  (headless Chromium has no push, so the reminder row is not in that number;
  its switch row and the quiet-hours row add about 110px).
- Not done: keeping the long sheet and folding more of it (every fold is a
  second tap and the screen stays long); tabs, considered and not built —
  "Invite" is an action, not a page, and four labels side by side would not
  fit in French at 390px.
- Tests: `test/settingsSummary.test.ts` (both summaries, both languages, the
  empty room). e2e `prefs.spec` "settings is a short list, and each row is a
  leaf with a way back" (the four rows and sign out and nothing else; each
  leaf shows its content and `leaf-back` returns to the list with the row
  focused; a choice in the device leaf shows in its summary; `page.goBack()`
  from a leaf returns to the list with the sheet open, and once more closes
  it). `fit.spec` "settings and its device leaf fit the small phone, joined
  and creator, in both languages" replaces "the creator's settings fit the
  small phone"; "every sheet fits the small phone without scrolling" gains
  the three leaves. `a11y.spec` checks the list and each leaf, both themes
  (its dad is in a room with no creator, so the room's leaf is the three
  switches, everybody's). Every spec that reached a control in Settings goes
  through the leaf that holds it now (`you`, `thisRoom`, `device` in
  `e2e/talk.ts`, mirrored in `prod/names.ts`).

## The call survives a switch away (2026-11-02)

- Marc: "The call that survives a switch away. Make it thoroughly good and
  clean code." On a phone, leaving the app mid-call to look at something is
  the common case.
- **The phone knows there is a call.** While he is on it, `useCall` publishes
  it through `navigator.mediaSession` (`mediaSession.ts`): the room's name as
  the title, "On the call" / "Dans l'appel" beside it, the app's icon, and the
  system's `hangup`, `togglemicrophone` and `togglecamera` wired to the app's
  own, with `setMicrophoneActive` / `setCameraActive` kept in step. Android's
  Chrome makes that the call notification with its own mute and hang-up; iOS
  shows what it can. All of it is cleared on leave — a notification for a call
  that ended would go on lying. Every call is guarded; a browser without it
  still has the call. The handlers read the newest callbacks through a ref, so
  a mute does not take the session down and put it back.
- **A picture follows him out.** `enterpictureinpicture` is registered while
  he is on the call, which is what lets Chrome float a picture by itself when
  he switches away. Which one is `pickPip` (pure, `callAway.ts`): the tile he
  enlarged, else whoever is speaking, else the first one showing; never his
  own preview; nothing when nobody shows a picture (then the call is sound,
  and the notification is what keeps it findable). The "Keep in view" button
  (`call-pip`) is on that same tile and only there, so the button and the
  switch away never disagree. It shows only where `pictureInPictureEnabled`.
  A per-tile button on every picture was considered: two ways of choosing
  what floats would sooner or later choose differently. Coming back to the
  app exits the floating window.
- **Coming back is still being on the call.** Nothing is paused or let go on
  `visibilitychange`; the stage is hidden on home, never unmounted, so the
  `<audio>` elements play on. While checking that, the `<audio>`s turned out
  to be two lists keyed differently (`p.memberId` while only heard,
  `a-${p.memberId}` while showing), so a dad turning his camera on or off had
  his `<audio>` remounted mid-word — against the rule that a camera never
  interrupts the sound. One list now, keyed by the dad. On the return each link
  is judged by `linkVerdict`: `failed` restarts ICE as before; `disconnected`
  restarts only once it has been down 10s, counted from when it was first seen
  so (`downSince` on the link) — a link that heals by itself is left to;
  `closed` is a dad gone and is dropped with his tile. Eight seconds later,
  if the room no longer counts him on the call, or there are others and not
  one link is connected (`callDropped`), the call row says "The call dropped —
  tap to rejoin", and the tap lets everything go and joins again. Alone on the
  call is not dropped. A link reaching `connected` clears it.
- **Found and fixed: a new socket did not re-announce the call.** `inCall`
  lives on the socket's attachment, and when a socket closes the room hangs
  the dad up with everybody else. Nothing on the client said "still in" on the
  new socket, so a phone whose socket dropped in the background came back
  showing the call while the others had taken him off it — the frozen "in" the
  brief was written against. The smallest honest fix is in `useCall` (not
  `useRoom`, not the worker): when `connection` goes back to `open` while he is
  in, his links are let go (the others have already dropped their end) and the
  room is sent `call` join with his mute; the roster that answers rebuilds the
  mesh exactly as a join does. "The call survives a reload" did not cover it:
  a reload starts the app over at `out`.
- **Clean code.** `useCall.ts` says at the top what lives where; the restart
  that the `failed` handler and the return both need is one `restart()`; every
  new effect lists what it reads (the return reads the roster through a ref, so
  joining or a roster change does not re-subscribe the listener). Signalling,
  ICE and negotiation are untouched.
- **What the tests could not see.** Headless Chromium never hides a page: a
  second page brought to the front, a minimised window
  (`Browser.setWindowBounds`), CDP focus emulation and a frozen lifecycle all
  leave `visibilityState` "visible" (tried in both Playwright's headless shell
  and the `chromium` channel). So the e2e overrides `document.visibilityState`
  and `hidden` and dispatches `visibilitychange` — exactly what the app
  listens to. The Media Session's metadata is readable; its handlers are not,
  so an `addInitScript` spy keeps every handler the app sets and calls them
  as the system would. Headless has no PiP window, so `requestPictureInPicture`
  is replaced by a recorder of which tile it was asked of. The dropped row is
  not driven end to end: it needs a link to die in a way a local mesh does
  not; its decision is unit-tested.
- Tests: `test/callAway.test.ts` (`pickPip` order, never "you", none without a
  picture, an enlarged tile whose camera went off; the session text in both
  languages; `linkVerdict` for failed, disconnected inside and past the grace,
  closed, and the healthy states; `callDropped`). e2e `call.spec` "the phone is
  told about the call, and the picture can follow him out" (title, artist and
  the four handlers; the system's mute is the app's; the one "Keep in view" is
  on Marc's tile with Sam's own camera on, and both it and the system's
  handler float Marc's tile; away and back keeps "2 on the call" and the very
  same live `<audio>`; the system's hang-up leaves and clears the session) and
  "a socket that drops mid-call comes back still on the call" (the socket cut
  through `routeWebSocket`; Sam's roster goes to one and back to two and he
  hears Marc again — it fails without the fix). "a dad can enlarge a tile"
  now presses the tile by name, the tile holding a second button.
  `a11y.spec` gains "on a call, with a picture that can float", both themes.

## One seen mark per dad, not per phone (2026-11-02)

- Marc asked: "One seen mark per dad, not per phone. Clean this up, make it
  thoroughly good and clean code." The mark the count, the divider, the tab
  title and the icon's badge are derived from lived only in each device's
  localStorage, so a dad who read everything on his phone came back to a
  laptop that still said "12 new" and wore the badge. Both his devices are
  ONE member row (a second device is only ever added by a link or a code from
  the first; `member_devices` holds its token), so the mark belongs there.
- **On the member, in D1**: migration 0032 adds `members.seen_seq` (NULL =
  never marked). A column, not a table, so `backupTables.ts` needs nothing.
  It goes live with the deploy's own `migrate:remote` on merge: a column add
  needs no hand (no backfill, nothing renamed), so `DEPLOY_ENABLED` stays on.
- **The wire**: client `{ t: 'seen', seq }` (a positive safe integer, else
  `bad_frame`); `room/seen.ts` writes it with `seen_seq IS NULL OR seen_seq <
?` in the WHERE, so it never goes backwards whatever the object remembers,
  and with `group_id` and `gone_at IS NULL` as the SQL audit wants. Only a
  write that MOVED the mark is relayed, as `{ t: 'seen', seq }`, to his other
  sockets (`getWebSockets(memberId)` minus the sender). **Nobody else is ever
  told**: whether a man has read a line is still his business; it just
  follows him now. `hello.seen` is his own mark, from the one members read
  that builds `hello.members` (`membersWithMark`), never anybody else's.
- **No throttle in the object**: the phone sends at most once a second.
  `room.memory.seen` (awake-only, per member, the furthest mark written or
  read in a hello since the object woke) skips the D1 write for a mark no
  further; it is claimed before the await, so two sockets racing with the same
  mark make one write. An eviction forgets it, which costs one write the
  WHERE turns into nothing.
- **The client**: `seen.ts` stays the pure store, now the local COPY: what the
  screen counts from before the socket says hello, and all there is when it
  cannot. `reconcile(local, remote)` is the further of the two, null-aware
  (two nulls stay null, so a dad new to the room on every device still starts
  at the newest line). `useSeen` is split in two: `useSeenMark` is the mark
  (local copy, the room's word, the divider, title and badge, sending) and
  `useSeen` is the list (pinned, following, the way down) and calls `read`
  when he is at the bottom of the conversation with the page showing —
  `shown` is now state, so coming back to the tab re-runs that rather than
  waiting for some other render. A read writes the copy at once and the room
  at most once a second (trailing, the newest mark), flushed at once on
  `pagehide` and on going hidden, and on unmount. The room's mark, when it is
  further, is written into the copy too, so a reload before the socket is back
  does not count them again. A device sends what it already had once on
  mount; `useRoom` keeps the furthest mark asked for (`wantSeen`) and sends it
  again on every open, like the outbox. `useRoom`'s frame switch now ends in
  a `never`, as the room's does.
- **The divider** keeps its rule (the boundary is set when the screen opens
  and when he comes back after half an hour) and is then settled against the
  room's mark the next time the room speaks, so "new since you were here"
  means since he was here on ANY of his devices. Known edge: back from away
  on a socket that never dropped, the settling waits for the room's next
  word on his mark, which is his other device reading further — that moves
  the divider once, forward, which is still true.
- Considered and not done: keeping the mark in the room object's storage
  (long-lived records belong in D1, and it must survive an eviction); a table
  of marks per device (the question is never "how far did this phone get");
  sending the mark on every scroll (once a second is plenty for a count on
  another screen).
- Tests: `test/seen.test.ts` (`reconcile`: the further of two, either alone,
  two nulls stay null). `test/room.test.ts` "the seen mark": kept on him, told
  to his other socket and not to another dad's (sentinel: a later typing
  frame reaches the other dad first) nor back to the sender; never backwards,
  and not-a-line seqs are `bad_frame` (sentinel: the next relay is the further
  mark); comes back in his next socket's hello and not in another dad's; a
  row already further refuses a lower mark and nothing is relayed. e2e
  `prefs.spec.ts` "reading on one of his phones clears the count on the
  other": two contexts paired into one dad (the pairing is now the
  `pairedDevice` helper the code test uses too), a third dad posts three
  lines; the phone on home says "3 new" and "(3)" in its title; the laptop
  reads; the phone's count and title clear with no reload while a fourth
  dad's "3 new" stays (the sentinel); then the phone's own copy is wound back
  to 1 and reloaded, and it still says nothing new — only `hello.seen` can
  say that.

## Hardening after a review (2026-11-02)

- Marc: "add tests, solidify, make sure this app is prod ready". A
  high-effort review of everything since 2026-10-31 found seventeen
  things; the real ones, fixed here with a test where there is logic:
  - `mentionAt` with the caret at nought read `lastIndexOf('@', -1)` as
    "from the start", so a restored draft beginning with "@" opened the tag
    list on its own. Nothing before the caret is nothing being typed.
  - The room claimed a seen mark in memory before the D1 write; a write
    that threw left the claim and the mark was never retried. The claim is
    given back on a throw.
  - "The call dropped" was decided once on return and only cleared by a
    link connecting; a dad alone on the call has no link to connect. It is
    decided again whenever the roster changes.
  - A mark's `held` flag was spent only by the click after a hold; a
    `pointercancel` (a scroll begun on the mark) left it set and swallowed
    the next tap. And a tap on the mark to put its card away also marked
    the line: the press that dismisses is remembered and is not a mark.
  - At the two-minute cap the recorder stopped but the microphone stayed
    open, its light on, until he pressed something. The tracks stop with
    the recorder; the clock stands at the cap.
  - A traversal that never lands (a restored tab whose one entry carries
    the stamp) held every later layer out of the history for good. The
    hook gives a landing 1.5s, then `lost()` enters the waiting layers.
  - `descending` (the ride down after "N new") could stay set when the ride
    never reached the bottom; it now expires 1.5s after the ride starts.
  - `pointing` on the list was set on every mousedown and cleared only by a
    focus that followed; a click that moved no focus left it set and the
    next Tab into the list did not land on the newest line.
  - The mention push did a members read for any "@" and sent to each named
    dad in turn inside the frame handler. It needs an "@" with a letter
    after it, sends in parallel, and runs in `waitUntil`, off the line's
    path.
  - The service worker put a dot on the icon for every push, even with the
    app open in front of him, and the app only cleared it when the count
    changed. No dot while a window is visible; a notification swiped away
    clears it too; and a notification that could not be shown still fails
    as it did before, instead of being swallowed on the way to the badge.
  - The face button on a line had `aria-label` and no sr-only span, against
    the rule.
- Left as they are, on purpose: the two duplicated class strings and the
  `coarse()` helper in the call bar (style, not fault), and the device
  summary's reads in Settings, which the hardening workstream closes.

## The loose ends of two days, closed (2026-11-02)

- Marc: "add tests, solidify, make sure this app is prod ready". These are
  the ends the agents of the last two days reported and nobody closed, and
  three more a code review found.
- **The mention push had no test.** `test/mentions-push.test.ts` drives real
  sockets through `/ws`. The suite has no VAPID keys (every push is a no-op,
  the case that must stay harmless), so the room object is handed a pair of
  its own through `runInDurableObject`, `fetch` is stubbed (the object shares
  the test's isolate), and each push is decrypted with the phone's own key
  (RFC 8291 the other way round). No seam was needed in `lines.ts`. Pinned:
  away he gets it, titled with the sender's name, tagged `tag-<sender>`, cut
  to 140 with an ellipsis; with his room open nothing; naming himself nothing;
  gone (a subscription row put back after leaving) nothing, and the next dad
  named still gets his. The departed case is held twice — `tellTheNamed`
  filters the gone and `TARGET` reads `gone_at IS NULL` — and the test holds
  either. A first draft of the test's own sentinel line contained the "@Sam"
  it followed and counted two pushes; the sentinel says nothing now.
- **The viewer's spring-back** is in its e2e: a 60px pull with the finger
  resting 150ms before the lift (no speed, so no flick) leaves the same
  picture and the track's `translate` back to nothing, having first seen it
  move. The rest is part of the gesture, not a wait for the app.
- **Settings' switches follow the room.** They were `useState(rooms)`, a copy
  taken on open, so the creator flipping one on his laptop left his phone's
  open sheet saying the old thing. Now the sheet keeps only its own flips on
  top of the `rooms` prop (`flips.ts`, pure): a flip stands until the room
  says the same thing — the socket's frame can come before or after the PUT's
  answer, and dropping it on the answer would show the old value for the gap
  (the shape CLAUDE.md records for the face) — and goes at once if the PUT
  fails. e2e "a switch flipped on his other device shows on the Settings
  already open" (a room of his own, his second device paired by code; it
  failed on the old code at the list's summary).
- **The creator's leaf had never been scanned**: the a11y dad's room has no
  creator. "the creator's room leaf reads, in light" opens a room from its own
  address, lets a second dad in so the handover and take-out have a name, and
  scans with `room-owning` open. No faults. One theme: its pieces are the same
  ones both runs above already read.
- **A search result's picture** passed no sender, so its alt was the file
  name; it passes the result's name now ("A photo from Marc Snapshot",
  `find.spec`).
- **Shift+Tab back up from the composer** walked into the list from its end:
  the browser's order is the list, then its children, so going backwards the
  last mark or link of the newest line comes first. The brief said to catch
  Shift+Tab in the field and focus the list. It was measured first, and the
  field's Shift+Tab goes to the attach button (an sr-only file input between
  the list and the field), not into the list — catching it in the field would
  have skipped attach and left the same fault one key further up. So the list
  catches it: a Shift+Tab (a window keydown in the capture phase, flag cleared
  after the task) whose focus lands on a control inside the list, coming from
  outside it, goes to the newest line. Only that key, because a closing menu
  or profile sheet puts the focus back on a control inside the list and that
  is where it belongs; a line's portalled menu is React's child of the list
  and is let alone. e2e "Shift+Tab from the composer comes up onto the newest
  line" (field, attach, newest line, arrows, and Tab down again: attach, field).
- **Settings asked about the reminder on every return to the list**, a
  service-worker lookup and a `GET /api/push` each time, and read the theme
  and text size off `<html>` while rendering. Settings now holds
  `useTheme`/`useTextSize` (they were only ever used by `Toggles`, which takes
  them as props now), asks about the reminder once per open, and `Remind`
  reports its switch up (`onOn`). e2e "the device row says what was chosen,
  and coming back to the list asks nothing" counts the requests (one for the
  list, one per opening of the device leaf, none for the two returns, the
  third leaf opening as the sentinel).
- **A restored draft that began with "@" opened the names on load**: the
  caret started at 0 and `lastIndexOf('@', -1)` finds the "@" at 0, so Enter
  put a name in at the start instead of sending. The caret starts at the end
  of the draft now (`mentionAt` refusing a caret of 0 is a separate change, not
  this branch's). e2e "a kept draft that starts with a name opens no names,
  and Enter sends it" checks before the field is focused, after the hello is
  in: focusing the field fires `select` and puts the caret right, which is
  why a first version of the test passed on the old code.

## His own line is never "new" (2026-11-04)

- Marc: after sending, the chat should end up where the down arrow takes it.
  `sent()` already did that; what undid it was the divider. A dad back in a
  room with nothing new holds a boundary nothing has crossed, and his own echo
  crossed it: `toRows` drew "new since you were here" above his line, `hasNew`
  flipped, and the landing effect scrolled to the divider and unpinned him.
  With a short line the scroll clamps at the end and it looks fine; with the
  keyboard up and a long line he was left 158px short.
- The first-sitting dad has `since === null`, and every e2e dad was one, so no
  test could see it. The new one reloads first.
- Fixed where it was wrong: `Since.me`, own lines are passed over and the
  divider goes before the first line by somebody else. The landing effect is
  unchanged.
- Beside an open table the follow-down was skipped because `watching` is false
  there, though the list is on the screen. That effect now reads `view`;
  `watching` still decides what counts as read.

## The list of recommendations (2026-11-04, planned, not built)

- Marc: the dads often talk about YouTube, Spotify and books, so could there
  be a hub for them. The plan is in PLAN.md.
- **A view of the lines, not a place to post.** A hub with posts of its own
  would start empty and split the talk in two. Most recommendations are already
  in the archive, and everything a line can do comes free.
- **Automatic and by hand, Marc's choice.** Automatic alone never finds a book
  named in passing, which has no link to detect; by hand alone starts empty and
  depends on anybody bothering. The cost, accepted: a throwaway video lands on
  the list too.
- **Written up rather than built, also Marc's choice.** Phase 1 is the first
  step when it comes back, and it needs no migration.

## Recommendations (2026-11-04, phase 1 built)

- **Host parsed, not searched.** The classifier takes `linkify`'s links and
  matches the parsed hostname, so a line and its list agree on what an address
  is and `?u=youtube.com` is nothing. The SQL's LIKE is only a net; `pickOf`
  decides.
- **Amazon is the honest hard case.** An address cannot say a thing is a book
  unless its product number is an ISBN-10, so only those match. Kindle ASINs
  (B0…) are missed on purpose; "any Amazon" would put a toaster on the list.
- **First recognised link wins**, one card per line. A line with a plain link
  and then a video is the video.
- **The filter is the server's**, so "Read" is the newest books, not the
  books among the newest 200 lines.
- **A departed dad's pick stays** (the line stays in the conversation); the
  item says `gone` so the card does not draw a face that links to nothing.
- **No `seq`.** The archive has none (the room object owns it), so the items are
  keyed by the line's id.
- **Cards fetch near, not on mount.** `LinkCard`'s hook fetches on mount, which
  on a long list is every page at once from the Worker. The card is a plain
  link until an IntersectionObserver (a screen ahead) mounts the preview.
- **Spotify oEmbed** answered from this laptop with title, cover and no author;
  whether Cloudflare's addresses are treated the same is unproved until the
  first deploy. A refusal falls back to the page's tags, then to the plain link.

## Recommendations, by hand (2026-11-04, phase 2 built)

- **One row per line, first adder keeps it.** Two dads adding the same line
  under different kinds would be an argument the list has no way to show; the
  first word stands and adding twice is harmless, so the menu never needs to
  know what is already listed.
- **No row for a recognised line.** The classifier already lists it, and a row
  would let a hand category quietly override a YouTube link into "Read". A
  hand category beats the classifier only where the classifier says nothing.
- **Rows cascade from the message** (reactions' route), so taking a line back
  needs no code in the retract path. Proved in `test/picks-write.test.ts`:
  D1 enforces the foreign keys under the test setup. Retracting still stirs,
  or an open list on another phone kept the card until it was reopened.
- **The filter moved into the SQL** with the union: `p.category = ? OR (no
row AND host fragment)`, so "Read" stays the newest books, hand-added and
  linked alike, and a hand "Listen" on a YouTube link is not under Watch.
- **The add box sends a chat frame with `pick`**, not a route that posts: the
  line must go through the outbox (works with the socket down, keeps its cid,
  is not doubled by a retry). The row is written after the archive write
  because it selects from `messages`; a failed archive lists nothing rather
  than a row with no line.
- **`pickCategories.ts`** exists because `protocol.ts` is in the entry bundle
  and `picks.ts` drags the classifier and the unfurler with it.
- **Three items under a label, not a submenu.** A Radix submenu opens on hover
  and is poor under a thumb; the items wrap with the menu's available width.
  The acknowledgement is the composer's status line, the app's own pattern for
  a small thing that is not worth a dialog.
- **`useNear` and `scrollMargin`.** `rootMargin` on the implicit root does not
  reach past an ancestor scroller's clip, so Phase 1's screen of lead was not
  there. `scrollMargin` (Chrome 120+) does; elsewhere cards load on arrival.

## Three more screens can be asked again (2026-12-27)

- Pictures, Recommendations and a dad's profile said their sentence when the
  read failed and stopped there: the only way to ask again was to leave the
  screen and come back. They now read through `useCalendar` and show
  `LoadFailed` with the sentence each already had.
- **A failed re-read used to replace a good list of recommendations** with the
  sentence, on every stir that met a dropped connection. It leaves it alone now.
- **Keyed, not reset.** `useCalendar` keeps what it shows when `read` changes, so
  the list is keyed on the filter and the profile on the dad: the old one goes
  in the same render, and its late answer finds nobody. That replaced the
  `AbortController` in `Picks`.
- `Find` is left out (typing asks again), and so is the in-and-out log in
  "Who's here" (it re-reads every five seconds). `Find` came in a day later,
  below, and the log on 2026-12-30, under "Who's here".

## A failed search can be asked again (2026-12-28)

- "Typing asks again" was only true of OTHER words: the same ones could not be
  searched twice without spoiling them first. `Find` now shows `LoadFailed`.
- **Not `useCalendar`.** That keeps what it shows and reads at once; a search
  waits for the typing and drops the old answer. The retry is the effect's own
  search, on the same `AbortController`, without the wait.
- **New words take the failure down at once.** Left up for the 250ms, a retry
  they had just aborted would have put its sentence back, about words that were
  gone.
- The sentence sits outside the `aria-live` region: it is an alert, and an alert
  inside a live region can be read out twice.

## A camera that opens after he hung up (2027-01-01)

- `toggleCamera` awaited the lens and then wrote to `local.current`, which
  hanging up had set to null. The throw was swallowed and the track never
  stopped: the camera stayed on after the call, with nothing on the screen. Back
  on a new call by then, the picture went into that one, unasked. `switchCamera`
  already compared the stream; the first press does too now.
- **The guard is the stream, not a boolean.** A permission prompt can sit there
  for a minute. A flag still up from the call he left would make the button on
  the next one do nothing. The switch had that fault with its own flag, so both
  share the one ref, and a switch that fails for an old call leaves the new one
  alone.
- **The camera answers like the microphone.** It used to say nothing at all
  when refused or busy. The sentence sits on the call's own row, under the button
  he pressed. A refusal and a device with no camera are not reported; anything
  else is `web.camera`.
- **The microphone had the same gap on unmount**: the room gone while the browser
  was asking left a stream nobody could stop.
