# Where dads stands

Live at **https://dads.marcportal.com**. A room is opened at the door and its
word is chosen there; nothing here knows it, and nothing here should.

Read [PLAN.md](PLAN.md) for the decisions this was built from, and
[CLAUDE.md](CLAUDE.md) for the rules that hold it together.

## What a dad can do

|                     |                                                                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Get in**          | Follow a link, or type the word, and a name. Remembered on that device forever. A second phone comes in by a link from the first, or, from a home-screen app, by an eight-character code typed on the first.                   |
| **Be invited**      | A link unfurls in a chat app with the room's name, its night and a picture, in the sender's language — and opens the door in it.                                                                                               |
| **Open a room**     | Anybody at the door can start one and choose its word. Whoever opens it owns its switches and its word, can hand it on, and can take a dad out. With JavaScript off, the page says so too.                                     |
| **Leave one**       | Any dad can walk out of a room from "Your rooms". What he said stays, under his name; the word brings him back.                                                                                                                |
| **Be in several**   | One phone, several rooms, and a sheet to move between them without typing a word again.                                                                                                                                        |
| **See at a glance** | The app opens on home, which asks one question: are you coming on Thursday. The door, a speech bubble, sits under it; Settings is in the corner.                                                                               |
| **Talk**            | Live chat with presence, typing, reconnect-and-backfill, day dividers, marks, replies quoted in the dad's colour (a swipe replies), edits, take-backs, link cards, voice notes held to talk, one seen mark across his devices. |
| **Find it again**   | Any word he half remembers, searched across the whole archive rather than the backfill.                                                                                                                                        |
| **Be heard**        | Voice call in the room, camera optional. Full WebRTC mesh.                                                                                                                                                                     |
| **Show something**  | Photos, clips and voice notes inline, photos shrunk in the browser. Two shelves: forty pictures and thirty voice notes; the oldest of its kind goes.                                                                           |
| **Album**           | Every picture the room holds as a grid (Menu, Pictures), the kept ones first; a tap opens the viewer.                                                                                                                          |
| **Look at it**      | A photograph opens full-screen in the app, moves to the next one, and saves to the phone.                                                                                                                                      |
| **Keep it**         | Any dad can take a picture off the shelf, exempt from it, so the next upload never reaches it; up to a hundred kept in a room.                                                                                                 |
| **Answer**          | A curated question that lasts a week, answered in front of the others. "Another question" while nobody has answered. What was asked before is one row away.                                                                    |
| **Be counted**      | Weekly 1–5, one honest line, one thing to try, and whether it happened. The weeks before are a tab.                                                                                                                            |
| **Play**            | Jaffre framed beside the conversation, name passed through, the table's state in its own panel head.                                                                                                                           |
| **Turn up**         | A standing dad night or one arranged evening: countdown, in / maybe / out with faces, what to get into, a nudge, an .ics.                                                                                                      |
| **Pick a date**     | With no evening to come, a shared month calendar; home shows the leading days one to a line, as calendar leaves. Anyone locks one in.                                                                                          |
| **Other nights**    | Any dad puts up a one-off evening beside dad night: in / maybe / out, only he edits or cancels it. Home gets one line for the nearest within ten days.                                                                         |
| **Recommend**       | A line with a Watch, Listen or Read link is on the list by itself; any other line goes on by hand from its menu, or from the list's own add box.                                                                               |
| **Know a dad**      | A name or a face on a line opens his profile: his answer for the night, his events, his answers, his week.                                                                                                                     |
| **Name a dad**      | "@Sam" in a line is Sam, in his colour; if he has no screen open, his phone is pushed.                                                                                                                                         |
| **Be reminded**     | A push the day before and when the night opens, per phone, never on by default. Quiet hours and a pause of 1, 8 or 24 hours are his, across every phone.                                                                       |
| **Take his words**  | Download his own lines, answers, check-ins and commitments from his profile. Never anybody else's.                                                                                                                             |

The conversation is only what the dads typed. The room used to narrate itself
(RSVPs, check-ins, seats at the table, the night being set, a closing summary);
since 2026-09-17 each of those lives on its own screen, and a `stir` frame tells
open screens to re-read.

## The shape of it

- **Cloudflare Worker** serves the API, the websockets and the built client.
  A scanner's probe (`/.env`, `/wp-admin/`, `*.php`, `*.yml`, `*.properties`,
  `/graphql`…) gets a plain 404 from it, not the app's shell.
- **One Durable Object per group** owns the live half: presence, chat fan-out,
  typing, the call's signalling, the leave-grace and dad-night alarms.
- **D1** owns everything that must outlive an eviction: members, the message
  archive, prompts, check-ins, commitments, media records.
- **R2** holds the photos, the clips and the voice notes, never publicly — always through the Worker, behind
  the session check, scoped to the caller's own group.

## Checks

```bash
npm run check         # everything CI's `ci` job runs, in its order; before every push to main
npm run typecheck
npm run lint
npm test              # 858, in workerd against the real migrations
npm run e2e           # 219, against the built stack (208 in Chromium, 11 on the iPhone)
npm run audit:contrast  # 104 colour pairs, both themes
npm run deploy        # build, then wrangler deploy
npm run prove         # against dads.marcportal.com itself, in its own room
npm run backup        # every D1 table into backups/, gitignored
```

Migrations are separate and go first: `npm run migrate:remote`.

## What has never been proven

Honest list. Everything else in here has a test standing behind it.

1. **The call between two real people on two real networks.** The mesh is
   tested with Chrome's fake devices, reaches a peer connection, and a camera
   turned on now really does appear on the other dad's screen — that has a
   test. Whether a human can hear a human, across two home routers, is not
   something a headless browser can answer. A Cloudflare Realtime relay is
   configured in production now (`dads-key`), so a dad behind a strict NAT has
   a way through as well — verified by `/api/ice` returning credentialed
   `turn:` and `turns:` servers alongside the STUN ones.
2. **What a real chat app does with an invite link.** The HTML a crawler
   receives is checked on the live site — one set of Open Graph tags, the
   room's name, the night in the sender's language, a 1200×630 picture — and
   an e2e pins it. What WhatsApp or iMessage then draws, and how long it
   caches a preview, is theirs; only sending one to a phone answers it.
3. **Being taken out of a room, on a real phone.** The e2e drives both
   sides in desktop Chromium, including a phone that never heard the
   `removed` frame: its refused socket asks `/api/me`, and a 204 sends it to
   the door. What a home-screen app on iOS does when it wakes days later into
   a room it is no longer in has not been seen.

The reminder was once on this list and has been driven end to end against
production; the newest half was on it too, and a real phone has been through
it since — both below.

## Proven: the reminder, and what it took to see it

A real Chrome, in a persistent profile on a real desktop, subscribed through
the app's own switch, and the night was set three minutes out on production.
The service worker showed `dads — The table's open.` The whole chain holds:
VAPID ES256, RFC 8291 aes128gcm, FCM accepting the POST, the push queued while
the browser was shut and delivered when it came back, the worker waking and
calling showNotification.

**It did not work on the first try, and that is the point of having done it.**
Chrome handed back `https://jmt17.google.com/fcm/send/…` — not the
`fcm.googleapis.com` its own documentation names — and the endpoint allowlist
refused it with a 400. Nobody would ever have seen that: the switch simply
would not have stayed on, for the browser most of the dads use. Google's hosts
are matched by suffix now and narrowed by path (`/fcm/send/`) instead, and the
real endpoint is in the test.

Three things had to be true before any of it could be observed, none of them
obvious: headless Chrome reports notifications as `denied` outright; a normal
Playwright context is incognito, and Chrome has no Push API there; and a
notification can be seen from the page through
`registration.getNotifications()`, which is what turns "it was sent" into
"it was shown".

What is still unproven is a human's eyes on a phone's lock screen, which is
now a cosmetic question rather than a technical one.

## Proven on a real phone

The newest half — search, the photo viewer, keeping a picture, and home as the
screen the app opens on — has been through a real phone on the live site
(2026-09-14), the day after it shipped. A photograph opened, a picture was
kept, a word from an old line was found again, and home said the right things
on a cold open. All of it worked.

That matters because none of it is what `npm run prove` proves. `prove` is
about the DEPLOYMENT: the domain, the assets binding answering before the
Worker, the headers that only exist because `public/_headers` shipped, and
secrets that are only set in production. It never opens the viewer, and a
headless browser has nothing to say about whether a photograph of somebody's
child looks right on a phone in a kitchen.

By 2026-09-22 everything since then has been played with on a phone as well:
home cut down to one question, the rooms, the calendar. Nothing was broken.
What came back was about the look: a few screens still need decluttering, and
some need to be more interesting to look at.

On 2026-09-25 every screen was walked at 390×667 in English, French and dark
by a headless phone and read off contact sheets — not a hand on a real one,
but the pass that found the night sheet's wrapped answers and the creator's
Settings running off the bottom. The afternoon's redesign was checked the same
way. By 2026-09-30 a real thumb had been over what that pass could not
answer: the splash and the glasses on a real screen, the voice note's length
on an iPhone, and the new look — the speech bubble, the leaves, the
segmented controls — in a hand rather than a headless browser.

## After the review, 2026-09-25

The rest of the day, once the review's list was closed. Each piece has its
own note in CLAUDE.md; this is the map.

- **Invites that unfurl.** `/i/<token>` is served by the Worker with Open
  Graph tags: the room's name, its night if one is still to come, and a
  picture (`og.png`, `og-fr.png`). An invite remembers the sender's language
  (migration 0023), so the preview speaks it and a friend's door opens in
  it. An expired or invented link gets the plain preview. The first live
  check caught the shell's own "dads" tags sitting ahead of the room's name;
  they are swapped out now, and a test insists on exactly one title.
- **Less to load.** The eight sheets load apart from the page and are fetched
  in the background once home has painted: initial JavaScript 564 kB to
  501 kB. A sheet whose code fails to arrive says so and offers a reload.
- **One look.** Home's "when's the next one" lists its days one to a line as
  calendar leaves; the door is a speech bubble with the face on it. A
  reply's quote is a card in the quoted dad's colour, the composer one
  rounded bar, the header's icons quiet and round. The question of the day
  sits on a card; the night sheet opens on a leaf with who is coming by
  face. Every choose-one-of-a-few is the same segmented control: home's
  answers, the week's 1–5, Settings' language and theme.
- **Hardening.** The accessibility suite walks a line's menu, the glasses
  picker and fitter, and home in all three shapes; it found the page behind
  an open menu still focusable (now inert) and the marks inside it announced
  as plain buttons (now menu choices). A leave armed for a member who has
  since been deleted is quiet instead of a stack trace. A continued line's
  clock no longer sits over the end of its words on a narrow screen.
- **Proving without the dads' room.** `npm run prove` writes into a room of
  its own (below), and ran green against everything above.

## The week of 2026-09-29

Planned as "solidify first, then one feature"; all of it shipped on the
Tuesday. The rules are in CLAUDE.md, and the reasoning is in
[docs/decisions.md](docs/decisions.md), which is where CLAUDE.md's history now lives.

- **The nightly e2e was red** from the 28th on: the poll spec paged one dad
  to next month and not the other. It was a test bug, and the same one was in `prod/`.
- **Tooling.** wrangler 4.143.1, vitest-plugin 1.3.3, typescript-eslint
  8.71, TypeScript 6.0 (typescript-eslint takes up to 6.0.x); `npm audit`
  clean. TypeScript 7 waits on typescript-eslint's peer range; vitest 5 did
  too, on its plugin's, and has since gone in.
- **`RoomDO` is its surface** — 1,812 lines down to 220, the rest in
  `src/worker/room/` — with no change in behaviour.
- **A face at the first paint.** `index.html` paints the splash's opening
  before any script runs. On the live site, on a phone profile (slow 4G, CPU
  ×4), first paint went from 1.72 s to 1.00 s. The rest is the stylesheet.
- **Leaving, and being taken out** (migration 0024). The creator removes a
  dad from Settings and his phone goes to the door, told why; any dad leaves
  from "Your rooms". Gone is a mark, not a delete: his lines, marks and weeks
  stay under his name. The creator hands the room on before leaving it. Not
  yet tried on a real phone.

## 2026-09-30

**A security read of the public repo**, as a stranger would read it, found
seven things. All are fixed, and the reasoning is in
[docs/decisions.md](docs/decisions.md) under Identity model.

1. **Opening a room answered "that word is taken"** after one lookup, with no
   limit — a way to test guesses at any room's word for free. Every word
   tried there now counts against the same ten-in-ten-minutes as the door.
2. **Changing a room's word did the same**, and counts the same way now.
3. **A successful join reset the guess limit**, so anybody with a room of
   his own could guess nine times, let himself in, and start again. Nothing
   resets it now; it runs out with its window.
4. **Another site could write as a logged-in dad.** The cookie is sent from
   every `*.marcportal.com`, jaffre included. A write or a socket from any
   other origin is refused now.
5. **A browser could forge the Worker's own headers** about the night and
   the face, and a forged night could set off the room's reminders. The
   Worker throws away every such header a browser sends before adding its
   own.
6. **The first table's code was the room's slug**, which any invite preview
   gives away. It gets the same random ending a new table does.
7. **A room name with a line break wrote extra lines into the calendar
   file.** It is escaped now.

The nightly e2e could also have been started by a fork's branch named
`main`; it now wants a push to this repository, and both workflows can only
read it.

**Tooling.** Lint now catches a promise nobody waits for and the two classic
hook mistakes. CI regenerates the Worker's generated types and fails if they
have drifted. Dependabot opens one grouped PR a month for npm and one for
GitHub Actions; CI decides whether a major can go. A tidy pass removed
exports nothing read, and `prod/` and the Playwright configs are typechecked
and linted with the rest.

**Production.** 3 dads, 9 lines in all, 1 RSVP, and nothing since the week
of 09-21. Too early to read anything into; look again in mid-October.

## The last review

A hostile read over the week that brought the glasses and the fit, the change
log, the crown, the splash and the iPhone project (2026-09-25; 35 commits,
about 5,900 lines), then every screen at 390×667 in English, French and dark.
Six defects were fixed the same day, and two things the walk turned up; every
one is pinned by a test that fails without the fix.

- **A resume past a hundred pruned pictures locked the phone out.** The two
  `IN (…)` queries the resume path builds were the only ones in the object
  not chunked at 80, and the local D1 refuses more than a hundred bound
  parameters just as the real one does: the hello threw, the client asked
  the same question again with the same `rev`, and a home-screen app never
  reloads. Every such query goes through one `chunks()` now.
- **A lost echo cost two self-inflicted reconnects.** The room dropped a
  re-sent cid in silence, so a phone whose socket died between the room
  taking the line and the echo reaching it held the line for ever — closed a
  perfectly good socket after eight seconds to try again, was ignored again,
  and closed again. The repeat is answered with the line it already became,
  and a line since taken back with a refusal that names it.
- **A line taken back from under an open menu swallowed every tap after it.**
  The "a menu is open" flag lived at module scope and was only ever reset by
  a close Radix reported; an unmount reports nothing. From then on every tap
  on every line was treated as the lift at the end of a long press. The flag
  comes down when an open menu unmounts.
- **A voice note recorded in Chrome had no length and no seeking** until it
  had played once, because a MediaRecorder webm carries no duration. The
  player now seeks past the end once on load, which makes the browser find
  out, and puts it back to nought.
- **Home overflowed the small phone with a full table and the night days
  away.** "Full table" shared the countdown's line, which does not exist
  past three days out; the row it then took was the ten pixels home had to
  spare. It takes the place of "In" before the names now, which costs a
  word rather than a line.
- **The fitter's footer hung fifty pixels past its popover in French**, and
  English fit by six. The footer wraps and the reset button says less.
- **The night sheet's three answers wrapped two-and-one** in both languages,
  under a card that had shown the same question as one row. It is home's
  control now (`Answers.tsx`).
- **The creator's Settings did not fit the phone.** The word and the handover
  came with a paragraph each, and the fit suite signs in as a joined dad who
  never sees them — and his sheet fills the phone to the pixel, so nothing
  of its own fits. Both are behind a control on the heading's own row now,
  and the suite opens a room of its own to measure the creator's sheet.

The read also confirmed clean: group scoping and authority on every route
added this week, SQL parameterisation, the three migrations against a live
D1, the one-alarm rule, the `rev` arithmetic and the `fresh` replace, the
origin check on every bridge event, reduced motion, the palette blocks and
the audit, and the dictionary. jaffre `c48042b` is deployed and its
`winners` shape matches what the room parses.

**The smaller ones, fixed the same afternoon**: the picker popover is a named
dialog, the fitter takes the focus when it opens, and a pair saving no longer
drops it; a pull on home that the phone cancels no longer leaves the mark
hanging; a default mark only gives way to one he uses more, and the row no
longer reshuffles under his thumb inside an open menu; a table name cut on a
space is trimmed, so that dad is nudged and crowned; a keyboard click inside
a line is never taken for the lift of a long press; the answer to an edit he
walked away from no longer clears or scolds the next one, and a live `edited`
settles only on his own words; a fit is refused over a face with no photo;
a mark by a dad not here tonight carries his name; the table's failure note
clears when a new table arrives; and the face preview's object URL is freed
when Settings closes. Four carry a test: the favourites, the table name and
the fit (unit), and the edit he walked away from (e2e). The rest are small
enough that the fix is the whole of it.

**Closed since**: the crown is claimed before the object waits on D1, so four
relays make one crown; "go in twice inside the film" holds the clock still and
fails every time the bug is back. Nothing from this review is open.

## The review before that

A hostile read over the fortnight that brought replies, edits, marks and the
emoji picker found three defects, and running `prove` against the live site
straight afterwards found two more. All five are fixed and every one is
pinned by a test.

- **An edit was cleared from the composer the moment `ws.send` did not
  throw** — the one thing this app has always said delivery is not. A man in
  a dead spot pressed Send, his new words vanished, and the line went on
  saying what it always said. An edit waits for its own line to come back
  changed now, keeps his words when it does not, and says so.
- **An `error` frame dropped the oldest line in the outbox**, which was a
  guess dressed as a rule: everything a dad can send is refused with the same
  handful of codes, so a refused edit threw away a perfectly good chat line.
  A refusal carries the sender's `cid` back and the outbox drops the line it
  names.
- **A quote outlived the retraction of the line it quoted** — the one place
  "a line can be taken back, and then it is gone" was not true, with his
  words back on every screen under somebody's answer. It goes now, in the
  tail and the archive; a quote still outlives an EDIT, which is what a
  snapshot is for.
- **The questions sheet was 26px wider than a 360px phone in French**, with
  the Add button off the right-hand edge. A menu row never wraps, and an
  implicit `auto` grid column takes the width of its widest child.
- **And so was the menu itself**, for a dad who had just arrived — because he
  is the one with both marks on his rows, which is the widest a row ever
  gets. Both grids are `minmax(0, 1fr)` now and every label gives way before
  the layout does.

The last two are the more interesting pair. Nothing local could have caught
either: the row that overflowed carries a COUNT, and a group that has never
been asked anything has no count on it — every local fixture was such a
group, so the row fit until the day the real one did not. The e2e fixture has
three days of questions behind it now, and the suite measures both sheets at
360 in French.

The pass confirmed clean: the reply snapshot's resolution and its bounds, the
edit and retract authority checks against the archive and the tail, the mark
allowlist before it reaches a column, the group scoping on every write, and
the double tap's exclusion of links, photographs and controls.

## Two before that

A hostile read over the fortnight that brought search, the viewer, keeping a
photograph, home and the `Room.tsx` decomposition found five defects. Four are
fixed, three of them pinned by a test:

- **The media listing was bounded by one shelf**, which was right until there
  were two: thirty voice notes would have hidden every photograph in the room
  from anything that asked.
- **The composer's picker died with the socket**, with nothing on the label to
  say so — a dad on a wifi-to-LTE hop tapping a `+` that did nothing.
- **A photograph on a search result was a button that went nowhere**, which is
  still a button to a thumb and to a screen reader.
- **`highlight` sliced the original at offsets found in the lowercased copy**,
  and lowercasing is not always length-preserving.
- **The same picture could be hung on two lines**, and retracting either
  deleted the blob out from under the other. No client could reach it; the
  room refuses it now, and a re-sent line is still dropped silently rather
  than refused, because an `error` frame costs the outbox the line it names.

The pass confirmed clean: the search route's parameterisation and its LIKE
escaping, the keep route's group scoping and its 404-not-403 refusal, the
content-type allowlist, and the seen-mark's derivation.

## And the one before that

A fresh adversarial review found eleven defects; all eleven are fixed and
four now have tests pinning them. Three mattered:

- **Stored XSS on our own origin** — an uploaded `text/html` or
  `image/svg+xml` was served back with the type the uploader declared. Types
  are an allowlist now, everything else downloads instead of rendering.
- **The backfill's `IN (…)` was unbounded** — past D1's parameter ceiling it
  would have thrown while building the hello frame, locking that dad into a
  reconnect loop.
- **The camera toggle reached nobody** — the mesh only let one side offer, so
  adding a track never renegotiated. It uses perfect negotiation now.

The review confirmed clean: group isolation, SQL parameterisation, the React
XSS surface, the WebRTC relay's spoofing resistance, the postMessage bridge,
the identity cookie, and the week and DST arithmetic.

## Proven since, and what it turned up

The jaffre bridge has now crossed between the two live apps: a second player
sat down at **the-dads** table on jaffre.marcportal.com and
`Secondchair sat down at the table.` appeared in the production room. That was
unproven #3.

Driving it turned up a defect on **jaffre's** side, since fixed and deployed.
`emitTableEvent`'s `ready` was reached only from the `roster` message, and
`welcome` sets the first roster itself — so `ready` had never fired in
production. Everything else crossed — seats, games, final scores — but dads
waits `SILENCE_MS` for _any_ event and was therefore telling every dad "the
table isn't answering in here", under a table that was working perfectly.
`welcome` now announces through the same path, pinned by an e2e in jaffre with
a stand-in embedder on its own origin. Verified live: the frame speaks, and the
warning is gone.

## Proven on a real clock

The jaffre table works inside the app on an iPhone — Safari gave the framed
game its storage, so the partitioning case the fallback exists for did not
happen there. The fallback stays: it costs nothing, and the next iOS release
is not ours to predict.

Dad night runs itself, both ends, on a real clock. Set five minutes out on
production, the room posted "Dad night. The table's open." at 14:03 with
nobody watching; set again so that a window closed five minutes later, it
posted "Dad night done — one dad turned up, 3 lines."

Changing the night cancels whatever was armed for the old one, which is right
and is worth knowing: resetting the slot two minutes after it opened is what
made the first summary never arrive.

(Both of those were room lines, and the room writes no lines now. The alarms
still fire on the same clock; the open reaches the phones that asked, and the
summary is gone.)

## Production, 2026-09-25

Two rooms. **Throwback daddies** (`throwback-daddies`), opened at the door on
2026-09-17, is the dads'. **The Prove Room** (`prove-room`) was made from the
laptop on 2026-09-25 for `npm run prove`, which used to write into the dads'
room and now never touches it; its word is in this machine's `.dev.vars`. The
room this document calls `the-dads` above no longer exists — production was
wiped and rebuilt before the repo went public. No room has been opened by
anybody else.

The last `prove`, after the day's final deploy: 28 passed, 2 passed on a
retry and 2 skipped — all four in the room-opening tests, which skip once an
address has opened its three rooms for the day, and this machine had run the
suite several times. One cleanup query hit a transient Cloudflare API error;
the database afterwards held no test members, items or rooms.

## Notes

- The word is all there is, so the only thing behind it is the join throttle: ten
  wrong guesses per IP per ten minutes, each costing a 100k-iteration PBKDF2.
  Real friction for a casual guesser, not much against somebody determined who
  knows the address. The invite links are the better way in. The room's
  creator changes the word from Settings, which also kills the invite links
  that were out, and can take a dad out of the room from the same place. From a laptop, without costing the group its history:
  `npm run group:create -- --slug <slug> --rotate --code "<code>" --remote`
- Every driven check against production joins as a new member, because a fresh
  browser is a fresh dad. `prove`'s teardown sweeps its own by name; anything
  driven by hand is swept with
  `delete from members where id not in (select distinct member_id from messages)`
