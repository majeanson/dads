import { expect, test, type Browser, type Page } from '@playwright/test';
import { E2E_HOME_GROUP } from './global-setup';
import { canBeReminded, night, talk } from './talk';

/**
 * Where the app opens.
 *
 * Two things, and deliberately only two: the night — what this is and when it
 * is — and the conversation, which is what it is for, with who is about
 * underneath the way in because that is what decides whether to go in now.
 * Settings is the corner's icon on home, and everything else is behind the
 * Menu button once he is in.
 */
test.describe.configure({ mode: 'serial' });

async function comeIn(
  browser: Browser,
  name: string,
  before?: (page: Page) => Promise<void>,
): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await before?.(page);
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_HOME_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  return page;
}

test('the first line ever said in a room counts on the door', async ({ browser }) => {
  // This runs first because the group is empty only once. A device that had
  // never seen the room waited for a line to anchor its mark to, and that
  // line BECAME the mark — so the first thing said in a group was the one
  // thing the door never counted. The room saying hello is the anchor now.
  const marc = await comeIn(browser, 'Early');
  const sam = await comeIn(browser, 'Opener');
  await expect(marc.getByTestId('home-new')).toHaveCount(0);

  await talk(sam);
  await sam.getByLabel('Say something').fill('is this thing on');
  await sam.getByRole('button', { name: 'Send' }).click();
  await expect(marc.getByTestId('home-new')).toContainText('1 new');

  await marc.context().close();
  await sam.context().close();
});

test('the app opens on home, and the conversation is one tap away', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');

  // Through the door and onto home, not into the conversation.
  await expect(marc.getByTestId('home')).toBeVisible();
  await expect(marc.getByLabel('Say something')).toBeHidden();

  await marc.getByTestId('home-go').click();
  await expect(marc.getByLabel('Say something')).toBeVisible();
  await expect(marc.getByTestId('home')).toBeHidden();

  // And back, by the group's own name — where a logo goes in every app
  // anybody has ever used.
  await marc.getByTestId('go-home').click();
  await expect(marc.getByTestId('home')).toBeVisible();

  await marc.context().close();
});

test('the door and home both say what this is', async ({ browser }) => {
  // A man handed a link should not have to join to find out what he is
  // joining, nor guess once he is in.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByTestId('door-lede')).toContainText('one night together');
  await context.close();

  const marc = await comeIn(browser, 'Curious');
  await marc.getByRole('button', { name: 'What this is', exact: true }).click();
  const about = marc.getByRole('dialog');
  await expect(about).toContainText('one night together');
  await expect(about).toContainText('Say if you’re coming');
  await about.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(marc.getByTestId('home')).toBeVisible();

  await marc.context().close();
});

test('home says when the night is, and takes his answer', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');

  // Set from the card itself: the night has no row of its own, on home or in
  // the conversation, because the card IS the night.
  await marc.getByTestId('dad-night').click();
  // The standing slot is behind one row now: with nothing on the books the
  // sheet IS the calendar, and a weekly-night form open under it would be a
  // second answer to the same question.
  await marc.getByTestId('night-standing').click();
  await marc.getByLabel('Day').selectOption('4');
  await marc.getByLabel('Time').fill('21:00');
  await marc.getByRole('button', { name: 'Save' }).click();
  await marc.getByRole('button', { name: 'Close', exact: true }).click();

  // Stacked, so the day and the hour are two lines rather than a sentence.
  const when = marc.getByTestId('home-when');
  await expect(when).toContainText('Thursday');
  await expect(when).toContainText('21:00');

  // Answering is on home rather than two taps into a sheet: who is coming is
  // the question that decides turnout.
  await marc.getByTestId('home-in').click();
  await expect(marc.getByTestId('home-who-coming')).toContainText('In: Marc');

  await marc.context().close();
});

test('an answer that did not save says so, and the next press takes it', async ({ browser }) => {
  const dad = await comeIn(browser, 'Dropped');
  // The night from the test above is still on the books. Its first read has
  // to have landed: a good read takes the line away again.
  await expect(dad.getByTestId('home-who-coming')).not.toHaveText('…');

  let refused = 0;
  await dad.route('**/api/rsvp', (route) => {
    if (route.request().method() !== 'PUT' || refused > 0) return route.continue();
    refused += 1;
    return route.abort();
  });

  await dad.getByTestId('home-in').click();
  const alert = dad.getByTestId('home').getByRole('alert');
  await expect(alert).toHaveText('Couldn’t save that. Try again.');
  await expect(dad.getByTestId('home-in')).toHaveAttribute('aria-pressed', 'false');
  await expect(dad.getByTestId('home-who-coming')).not.toContainText('Dropped');

  await dad.getByTestId('home-in').click();
  await expect(dad.getByTestId('home-in')).toHaveAttribute('aria-pressed', 'true');
  await expect(dad.getByTestId('home-who-coming')).toContainText('Dropped');
  await expect(alert).toHaveCount(0);
  await expect(dad.getByTestId('dad-night')).toBeVisible();

  await dad.context().close();
});

test('saying he is coming offers the reminder once, and "not now" is kept', async ({ browser }) => {
  const dad = await comeIn(browser, 'Reminded');
  // The local server has no VAPID keys, so it answers 503 and nothing is
  // offered. Pretend it has some: the offer is what is under test, not the
  // push service, which needs a headed browser to prove. Headless Chromium
  // also reports notifications as denied whatever is granted, which is
  // "blocked" and never offered: the page is told nobody has asked yet.
  await dad.evaluate(() =>
    Object.defineProperty(Notification, 'permission', { get: () => 'default' }),
  );
  await dad.route('**/api/push*', (route) =>
    route.fulfill({ json: { key: 'BKey', known: false } }),
  );

  // The night from the test above is still on the books.
  await dad.getByTestId('home-in').click();
  await expect(dad.getByTestId('remind-offer')).toBeVisible();
  // It stands in for the night's quiet row until he answers it.
  await expect(dad.getByTestId('dad-night')).toHaveCount(0);

  await dad.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(dad.getByTestId('remind-offer')).toHaveCount(0);
  await expect(dad.getByTestId('dad-night')).toBeVisible();

  // Asked once per phone: a second answer does not ask again.
  await dad.getByTestId('home-maybe').click();
  await expect(dad.getByTestId('home-who-coming')).toContainText('Might: Reminded');
  await dad.getByTestId('home-in').click();
  await expect(dad.getByTestId('home-who-coming')).toContainText('Reminded');
  await expect(dad.getByTestId('remind-offer')).toHaveCount(0);

  await dad.context().close();
});

test('a reminder that did not save says so and stays offered', async ({ browser }) => {
  let saves = 0;
  const dad = await comeIn(browser, 'Unsaved', (page) =>
    canBeReminded(page, () => {
      saves += 1;
      return false;
    }),
  );
  const asked = () => dad.evaluate(() => localStorage.getItem('dads.remind.asked'));
  const alert = dad.getByTestId('home').getByRole('alert');

  // The night from the test above is still on the books.
  await expect(dad.getByTestId('home-who-coming')).not.toHaveText('…');
  await dad.getByTestId('home-in').click();
  const offer = dad.getByTestId('remind-offer');
  await expect(offer).toBeVisible();
  await expect(alert).toHaveCount(0);

  // It used to vanish here as if it had worked, and never come back.
  await dad.getByTestId('remind-offer-yes').click();
  await expect(alert).toHaveText('That didn’t save. Try again.');
  await expect(offer).toBeVisible();
  expect(await asked()).toBeNull();

  // Pressing it again really does try again.
  await dad.getByTestId('remind-offer-yes').click();
  await expect.poll(() => saves).toBe(2);
  await expect(alert).toHaveText('That didn’t save. Try again.');

  // An answer that did not save takes the row, alone; once one does, the
  // offer is back and still says what happened to it.
  let refused = 0;
  await dad.route('**/api/rsvp', (route) => {
    if (route.request().method() !== 'PUT' || refused > 0) return route.continue();
    refused += 1;
    return route.abort();
  });
  await dad.getByTestId('home-maybe').click();
  await expect(alert).toHaveText('Couldn’t save that. Try again.');
  await expect(offer).toHaveCount(0);
  await dad.getByTestId('home-maybe').click();
  await expect(alert).toHaveText('That didn’t save. Try again.');
  await expect(offer).toBeVisible();

  // And "Not now" is still an answer.
  await dad.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(offer).toHaveCount(0);
  await expect(alert).toHaveCount(0);
  await expect(dad.getByTestId('dad-night')).toBeVisible();
  expect(await asked()).toBe('1');

  await dad.context().close();
});

test('saying no to the browser is an answer, not an error', async ({ browser }) => {
  const dad = await comeIn(browser, 'Refuser', (page) => canBeReminded(page, () => false));
  await dad.evaluate(() => localStorage.setItem('e2e.permission', 'denied'));
  await dad.getByTestId('home-in').click();
  await dad.getByTestId('remind-offer-yes').click();
  // The offer is gone for good and the night's row is back in its place.
  await expect(dad.getByTestId('dad-night')).toBeVisible();
  await expect(dad.getByTestId('home').getByRole('alert')).toHaveCount(0);
  expect(await dad.evaluate(() => localStorage.getItem('dads.remind.asked'))).toBe('1');

  await dad.context().close();
});

test('the header counts who is about, and home counts what he has not read', async ({
  browser,
}) => {
  const marc = await comeIn(browser, 'Marc');
  const sam = await comeIn(browser, 'Sam');

  // Who is about is not on home any more — home asks one question, and that
  // is not it. The header counts them live, because the socket is open behind
  // both screens, and the count is the way into the roster. Read by NAME
  // rather than as a number: the 15s leave grace means a dad from the test
  // before this one can still be counted for a moment.
  await marc.getByTestId('connection').click();
  await expect(marc.getByTestId('here')).toContainText('Sam');
  await marc.getByRole('button', { name: 'Close', exact: true }).click();

  // Sam talks while Marc is standing on home. The way in says how many.
  // Counted as a CHANGE rather than an absolute: the room's own lines are
  // lines too, and an earlier test in this group set the night.
  const count = async () => {
    const mark = marc.getByTestId('home-new');
    if ((await mark.count()) === 0) return 0;
    return Number(/\d+/.exec((await mark.textContent()) ?? '')?.[0] ?? 1);
  };
  const before = await count();

  await talk(sam);
  await sam.getByLabel('Say something').fill('bedtime was a war tonight');
  await sam.getByRole('button', { name: 'Send' }).click();
  await expect.poll(count).toBe(before + 1);

  // And going in clears it.
  await marc.getByTestId('home-go').click();
  await expect(marc.getByTestId('line').filter({ hasText: 'bedtime was a war' })).toBeVisible();
  await marc.getByTestId('go-home').click();
  await expect(marc.getByTestId('home-new')).toHaveCount(0);

  await marc.context().close();
  await sam.context().close();
});

test('what he has already read is not announced again on the next open', async ({ browser }) => {
  const marc = await comeIn(browser, 'Reader');
  const sam = await comeIn(browser, 'Teller');

  await talk(sam);
  for (const line of ['one', 'two', 'three']) {
    await sam.getByLabel('Say something').fill(`something ${line}`);
    await sam.getByRole('button', { name: 'Send' }).click();
    await expect(sam.getByTestId('line').filter({ hasText: `something ${line}` })).toBeVisible();
  }

  // He reads them: into the conversation, at the bottom, tab in front of him.
  await marc.getByTestId('home-go').click();
  await expect(marc.getByTestId('line').filter({ hasText: 'something three' })).toBeVisible();
  await marc.getByTestId('go-home').click();
  await expect(marc.getByTestId('home-new')).toHaveCount(0);

  // And a cold open says nothing new, because it counts against what he has
  // read rather than tallying whatever the backfill happens to carry. That
  // tally began each load at nought, which announced the whole evening again.
  await marc.reload();
  await expect(marc.getByTestId('connection')).toHaveText(/here$/);
  await expect(marc.getByTestId('home')).toBeVisible();
  await expect(marc.getByTestId('home-new')).toHaveCount(0);

  // A line said while he is on home still counts, and only that one.
  await sam.getByLabel('Say something').fill('and one more');
  await sam.getByRole('button', { name: 'Send' }).click();
  await expect(marc.getByTestId('home-new')).toContainText('1 new');

  await marc.context().close();
  await sam.context().close();
});

test('the icon carries the true count, and opening on nothing new clears it', async ({
  browser,
}) => {
  // 2026-11-02: a push now puts an unnumbered dot on the icon while the app
  // is closed (`sw.js`). The app owns the number once it runs, so a cold open
  // with nothing unread has to take the dot off. The Badging API is stubbed
  // to a log: headless Chromium has no icon to put a badge on.
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const log: unknown[] = [];
    (window as unknown as { badges: unknown[] }).badges = log;
    Object.defineProperty(Navigator.prototype, 'setAppBadge', {
      configurable: true,
      value: (n?: number) => (log.push(n ?? 'dot'), Promise.resolve()),
    });
    Object.defineProperty(Navigator.prototype, 'clearAppBadge', {
      configurable: true,
      value: () => (log.push('clear'), Promise.resolve()),
    });
  });
  const marc = await context.newPage();
  await marc.goto('/');
  await marc.getByLabel('The word').fill(E2E_HOME_GROUP.code);
  await marc.getByLabel('Your name').fill('Badged');
  await marc.getByRole('button', { name: 'Come in' }).click();
  await expect(marc.getByTestId('connection')).toHaveText(/here$/);
  const sam = await comeIn(browser, 'Badger');
  const badges = () => marc.evaluate(() => (window as unknown as { badges: unknown[] }).badges);
  const say = async (text: string) => {
    await sam.getByLabel('Say something').fill(text);
    await sam.getByRole('button', { name: 'Send' }).click();
  };

  await talk(sam);
  await say('a line for the badge');
  await expect.poll(async () => (await badges()).at(-1)).toBe(1);

  // Going in reads it, and the icon says so.
  await marc.getByTestId('home-go').click();
  await expect.poll(async () => (await badges()).at(-1)).toBe('clear');

  // A cold open on nothing new clears whatever the worker left there, and sets
  // nothing — until a line arrives, which is the sentinel that it would have.
  // From home, or the reload would open in the conversation and read it.
  await marc.getByTestId('go-home').click();
  await marc.reload();
  await expect(marc.getByTestId('connection')).toHaveText(/here$/);
  await expect.poll(badges).toContain('clear');
  await say('and a second one');
  await expect.poll(async () => (await badges()).at(-1)).toBe(1);
  expect((await badges()).filter((b) => b !== 'clear')).toEqual([1]);

  await context.close();
  await sam.context().close();
});

test('in, straight back out, and in again: the door still works', async ({ browser }) => {
  // The splash into the conversation runs most of a second. A second press
  // inside it used to do nothing at all — a dead button on home — because the
  // film was a flag, and setting it true over true is no change.
  //
  // The clock is held still, so the second press lands inside the first film
  // on any machine. Racing it by speed alone passed on a slow runner whether
  // the bug was there or not.
  const page = await comeIn(browser, 'Quick Door');
  const room = page.locator('main.room');
  await expect(room).toHaveAttribute('data-view', 'home');
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));

  await page.getByTestId('home-go').click();
  // Far enough for the screen to switch under the glasses (`onCovered`), and
  // nowhere near the end of the film.
  await page.clock.runFor(150);
  await expect(room).toHaveAttribute('data-view', 'talk');
  await page.getByTestId('go-home').click();
  await expect(room).toHaveAttribute('data-view', 'home');

  // Still inside the first film: this is the press that used to be dead.
  await expect(page.getByTestId('splash')).toHaveCount(1);
  await page.getByTestId('home-go').click();
  await page.clock.runFor(150);
  await expect(room).toHaveAttribute('data-view', 'talk');

  await page.clock.runFor(3000);
  await expect(page.getByTestId('splash')).toHaveCount(0);
  await page.context().close();
});

test('the way back is its own control, first in the header', async ({ browser }) => {
  const marc = await comeIn(browser, 'Ned');
  const sam = await comeIn(browser, 'Otto');

  // The way back is a control of its own, not the group's name.
  await marc.getByTestId('home-go').click();
  const back = marc.getByTestId('go-home');
  await expect(back).toBeVisible();
  await expect(back).toHaveAccessibleName('Home');
  const box = (await back.boundingBox())!;
  expect(box.height, 'a thumb has to be able to hit it').toBeGreaterThanOrEqual(36);
  await back.click();
  await expect(marc.getByTestId('home')).toBeVisible();

  await marc.context().close();
  await sam.context().close();
});

test('home keeps up with who is coming while he sits on it', async ({ browser }) => {
  const marc = await comeIn(browser, 'Pim');
  const sam = await comeIn(browser, 'Quill');

  // Marc stays on home. Sam goes and answers from the sheet.
  await expect(marc.getByTestId('home')).toBeVisible();
  await night(sam);
  await sam.getByTestId('rsvp-in').click();
  await expect(sam.getByTestId('rsvp-who')).toContainText('Quill');

  // Home is a live screen, so it must not go on showing a list the room has
  // already contradicted a foot below.
  await expect(marc.getByTestId('home-who-coming')).toContainText('Quill', { timeout: 10_000 });

  await marc.context().close();
  await sam.context().close();
});

test('he walks in on the divider, not at the top of the week', async ({ browser }) => {
  const marc = await comeIn(browser, 'Rune');
  const sam = await comeIn(browser, 'Sable');

  // A week's worth behind him, so that the top of the list and the divider
  // are nowhere near each other. With a short conversation both are on the
  // screen at once and the bug is invisible.
  await talk(sam);
  for (let i = 0; i < 25; i++) {
    // Padded, and that is not a decoration. A line's own text runs straight
    // into the clock beside it, so unpadded "…this 2" at 4:22 PM reads as
    // "…this 24:22 PM" and a substring match for "…this 24" finds two lines.
    // The suite passed all morning and broke after four o'clock.
    await sam.getByLabel('Say something').fill(`a week of this ${String(i).padStart(2, '0')}`);
    await sam.getByRole('button', { name: 'Send' }).click();
  }
  await expect(sam.getByTestId('line').filter({ hasText: 'a week of this 24' })).toBeVisible();

  // Marc reads everything, then goes back out to home.
  await marc.getByTestId('home-go').click();
  await expect(marc.getByTestId('line').filter({ hasText: 'a week of this 24' })).toBeVisible();
  await marc.getByTestId('go-home').click();
  await expect(marc.getByTestId('home-new')).toHaveCount(0);

  // A reload, because the boundary is where he got to BEFORE this sitting:
  // a device that has never opened the room has nothing to catch up on, by
  // design, so the divider only exists from the second visit.
  await marc.reload();
  await expect(marc.getByTestId('connection')).toHaveText(/here$/);
  await expect(marc.getByTestId('home')).toBeVisible();

  // Sam talks while Marc is standing on home.
  for (const line of ['first', 'second', 'third']) {
    await sam.getByLabel('Say something').fill(`while he was out ${line}`);
    await sam.getByRole('button', { name: 'Send' }).click();
    await expect(sam.getByTestId('line').filter({ hasText: `out ${line}` })).toBeVisible();
  }
  await expect(marc.getByTestId('home-new')).toContainText('3 new');

  // And in. The divider effect used to fire behind home, where the stage is
  // display:none — the scroll went nowhere, the once-per-boundary guard was
  // spent, and `pinned` was turned off, so he arrived at the OLDEST line of
  // the backfill with nothing left to correct it.
  await marc.getByTestId('home-go').click();
  const since = marc.getByTestId('since');
  await expect(since).toBeVisible();
  await expect(since).toBeInViewport();

  await marc.context().close();
  await sam.context().close();
});

test('home is the night and the door, with Settings in its corner', async ({ browser }) => {
  const marc = await comeIn(browser, 'Barnaby');

  // The night and the door, and nothing else on the screen: no rows, no
  // Menu button. Settings is the corner's one icon, and the invite is in it.
  await expect(marc.getByTestId('home-when')).toBeVisible();
  await expect(marc.getByTestId('home-go')).toBeVisible();
  await expect(marc.getByRole('navigation', { name: 'Rooms' })).toHaveCount(0);
  await expect(marc.getByRole('button', { name: 'Menu' })).toHaveCount(0);
  await marc.getByTestId('home-settings').click();
  await expect(marc.getByTestId('settings')).toBeVisible();
  await marc.getByTestId('settings-invite').click();
  await expect(marc.getByTestId('invite')).toBeVisible();
  await marc.getByRole('button', { name: 'Close', exact: true }).click();

  // In the conversation the rows are behind the Menu button, so what is
  // waiting for him is a mark on the button, and said in words on the row.
  await marc.getByTestId('home-go').click();
  await expect(marc.getByTestId('mark-menu')).toBeVisible();
  await marc.getByRole('button', { name: 'Menu' }).click();
  await expect(marc.getByTestId(/^mark-(board|prompts)$/).first()).toBeVisible();

  await marc.context().close();
});

test('home never says nobody has answered before it has asked', async ({ browser }) => {
  // The one thing on home that is fetched rather than pushed is who is
  // coming, and home paints before the answer lands. Nothing then is "I do
  // not know", and printing "Nobody has said yet" is the app inventing bad
  // news about turnout and correcting itself a second later.
  const context = await browser.newContext();
  const page = await context.newPage();
  // Held open and never answered, which is the state every cold open passes
  // through. Installed before the first navigation, which is when the route
  // has to exist.
  let asked = false;
  await page.route('**/api/night', () => {
    asked = true;
  });

  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_HOME_GROUP.code);
  await page.getByLabel('Your name').fill('Peregrine');
  await page.getByRole('button', { name: 'Come in' }).click();

  const coming = page.getByTestId('home-who-coming');
  await expect(coming).toBeVisible();
  await expect.poll(() => asked).toBe(true);
  await expect(coming).toHaveText('…');

  await context.close();

  // And once it HAS been answered, it says so. A fresh browser, because the
  // held request above cannot be handed back — and a fresh dad, because a new
  // context is a new member.
  const told = await comeIn(browser, 'Peregrine Two');
  await expect(told.getByTestId('home-who-coming')).not.toHaveText('…');
  await told.context().close();
});

test('a fourth dad in fills the table, and home says so', async ({ browser }) => {
  // Four is a table of Jaffre. Seated by request rather than through the
  // door: this is about what the watching dad's home does, not about joining.
  const watcher = await comeIn(browser, 'Tablewatch');
  await watcher.evaluate(() =>
    fetch('/api/night', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ night: { weekday: 4, time: '21:00', tz: 'America/Montreal' } }),
    }),
  );
  await expect(watcher.getByTestId('home-when')).toBeVisible();

  const seated = [];
  for (const name of ['Seat One', 'Seat Two', 'Seat Three', 'Seat Four']) {
    const context = await browser.newContext();
    const res = await context.request.post('/api/join', {
      data: { code: E2E_HOME_GROUP.code, displayName: name },
    });
    expect(res.ok()).toBe(true);
    expect((await context.request.put('/api/rsvp', { data: { answer: 'in' } })).ok()).toBe(true);
    seated.push(context);
  }

  // Without a reload: the answers stir the screen, and the fourth fills it.
  await expect(watcher.getByTestId('home-full')).toBeVisible({ timeout: 15_000 });
  await expect(watcher.getByTestId('home-who-coming')).toContainText('Seat Four');

  for (const context of seated) await context.close();
  await watcher.context().close();
});

test('the first frame comes down, at the door and in the room', async ({ browser }) => {
  // index.html paints the splash's opening before any script has run. It
  // catches no pointer and every control under it is "visible" to a test, so
  // a shell that never came down would pass every other spec in here while
  // a dad looked at a blue face for ever. This is the one that would notice.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByLabel('The word')).toBeVisible();
  await expect(page.locator('#shell')).toHaveCount(0);

  await page.getByLabel('The word').fill(E2E_HOME_GROUP.code);
  await page.getByLabel('Your name').fill('Shell Watcher');
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);

  // A returning dad: the shell hands over to the splash, and both go.
  await page.reload();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.locator('#shell')).toHaveCount(0);
  await expect(page.getByTestId('splash')).toHaveCount(0);

  await context.close();
});

test('with no script, the shell steps aside for what this is and how to start', async ({
  browser,
}) => {
  // Only script takes the shell down; without it a face would cover the page
  // for ever. The noscript hides it and says, in both languages, what is here.
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#shell')).toBeHidden();
  // Playwright's text matching skips everything inside <noscript> (getByText,
  // hasText), so the lines are found by class and read through innerText.
  const lines = page.locator('.no-script');
  await expect(lines).toBeVisible();
  const en = await lines.innerText();
  expect(en).toContain('A private room for a few dads: say if you’re coming to dad night');
  expect(en).toContain('Come in with the word you were given, or open a room of your own');
  expect(en).toContain('The app needs JavaScript turned on.');
  const fr = lines.locator('[lang="fr"]');
  await expect(fr).toBeVisible();
  const said = await fr.innerText();
  expect(said).toContain('Entre avec le mot qu’on t’a donné, ou ouvre ton salon à toi');
  expect(said).toContain('L’app a besoin de JavaScript pour marcher.');
  // Nothing runs off the side of a phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await context.close();
});

test('the first frame comes down on the screen that says the house is unreachable', async ({
  browser,
}) => {
  // The third way out of "loading": neither the door nor the room. The shell
  // must not sit over the one message that explains what is wrong.
  const context = await browser.newContext();
  const page = await context.newPage();
  let asked = 0;
  let answer = () => {};
  await page.route('**/api/me', async (route) => {
    asked += 1;
    // Every ask after the first waits for the test, so "retrying" can be seen.
    if (asked > 1) await new Promise<void>((resolve) => (answer = resolve));
    await route.fulfill({ status: 500, body: 'down' });
  });
  await page.goto('/');
  const message = page.getByText('Can’t reach the house right now.');
  await expect(message).toBeVisible();
  await expect(page.locator('#shell')).toHaveCount(0);

  // And it is not a dead end: a home-screen app has no reload button.
  const again = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(again).toBeVisible();
  await again.click();
  await expect.poll(() => asked).toBe(2);
  await expect(again).toHaveAttribute('aria-busy', 'true');
  await expect(message).toBeVisible();
  // A second press while it asks is not a second ask.
  await again.click();
  answer();
  await expect(again).toHaveAttribute('aria-busy', 'false');
  await expect(message).toBeVisible();
  expect(asked).toBe(2);

  await page.unroute('**/api/me');
  await again.click();
  await expect(page.getByLabel('The word')).toBeVisible();
  await expect(message).toHaveCount(0);
  await context.close();
});

/** Holds every ask for the session until the test lets that one go. */
async function holdSession(page: Page) {
  const held: ((failed?: boolean) => Promise<void>)[] = [];
  await page.route('**/api/me', async (route) => {
    await new Promise<void>((resolve) => {
      held.push(async (failed) => {
        await (failed ? route.abort() : route.continue());
        resolve();
      });
    });
  });
  return held;
}

test('an ask that hangs says the house is unreachable', async ({ browser }) => {
  // A request that neither answers nor fails left the shell's face up, with
  // no words, for ever.
  const context = await browser.newContext();
  const page = await context.newPage();
  const reports: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/oops')) reports.push(req.url());
  });
  await page.clock.install();
  const held = await holdSession(page);
  await page.goto('/');
  await expect.poll(() => held.length).toBe(1);
  await expect(page.locator('#shell')).toHaveCount(1);

  await page.clock.fastForward(10_000);
  await expect(page.getByText('Can’t reach the house right now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect(page.locator('#shell')).toHaveCount(0);
  // Slow is not a fault.
  expect(reports).toEqual([]);

  await held[0]!();
  await context.close();
});

test('an answer that comes after the unreachable screen still wins', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install();
  const held = await holdSession(page);
  await page.goto('/');
  await expect.poll(() => held.length).toBe(1);
  await page.clock.fastForward(10_000);
  const message = page.getByText('Can’t reach the house right now.');
  await expect(message).toBeVisible();

  await held[0]!();
  await expect(page.getByLabel('The word')).toBeVisible();
  await expect(message).toHaveCount(0);
  expect(held.length).toBe(1);
  await context.close();
});

test('asking again has a time limit of its own', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install();
  const held = await holdSession(page);
  await page.goto('/');
  await expect.poll(() => held.length).toBe(1);
  await page.clock.fastForward(10_000);
  const message = page.getByText('Can’t reach the house right now.');
  const again = page.getByRole('button', { name: 'Try again', exact: true });

  // The second hangs too, and the button comes free for a third.
  await again.click();
  await expect.poll(() => held.length).toBe(2);
  await expect(again).toHaveAttribute('aria-busy', 'true');
  await page.clock.fastForward(10_000);
  await expect(again).toHaveAttribute('aria-busy', 'false');
  await again.click();
  await expect.poll(() => held.length).toBe(3);

  // The first failing late changes nothing: the third is still being asked.
  const failed = page.waitForEvent('requestfailed', (req) => req.url().endsWith('/api/me'));
  await held[0]!(true);
  await failed;
  await expect(message).toBeVisible();
  await expect(again).toHaveAttribute('aria-busy', 'true');

  // The second's answer brings up the door, and the third's, coming after,
  // does not touch it.
  await held[1]!();
  await expect(page.getByLabel('The word')).toBeVisible();
  await page.getByLabel('Your name').fill('Late');
  const last = page.waitForResponse('**/api/me');
  await held[2]!();
  await last;
  await expect(page.getByLabel('Your name')).toHaveValue('Late');
  await expect(message).toHaveCount(0);
  await context.close();
});

test('a device link being claimed is not on the clock', async ({ browser }) => {
  // It is good once: giving up on it, or sending it twice, would waste it.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install();
  const held = await holdSession(page);
  let claims = 0;
  let answer = () => {};
  await page.route('**/api/link/claim', async (route) => {
    claims += 1;
    await new Promise<void>((resolve) => (answer = resolve));
    await route.fulfill({ status: 410, json: { error: 'expired' } });
  });
  await page.goto(`/#link=${'a'.repeat(43)}`);
  await expect.poll(() => claims).toBe(1);
  await page.clock.fastForward(30_000);
  expect(held.length).toBe(0);

  // Only now is the session asked for, with the whole ten seconds to answer.
  answer();
  await expect.poll(() => held.length).toBe(1);
  const message = page.getByText('Can’t reach the house right now.');
  await expect(message).toHaveCount(0);
  await expect(page.locator('#shell')).toHaveCount(1);
  await page.clock.fastForward(10_000);
  await expect(message).toBeVisible();

  await held[0]!();
  await expect(page.getByLabel('The word')).toBeVisible();
  expect(claims).toBe(1);
  await context.close();
});

test('the unreachable screen lets him in by itself when the network is back', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('**/api/me', (route) => route.fulfill({ status: 500, body: 'down' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();

  await page.unroute('**/api/me');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByLabel('The word')).toBeVisible();
  await context.close();
});
