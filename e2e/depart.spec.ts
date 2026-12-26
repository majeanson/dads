import {
  expect,
  test,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import { home, menu, talk, thisRoom } from './talk';

/**
 * Leaving a room, and being taken out of one.
 *
 * Both need a room with a creator, which no seeded group has, so each test
 * opens its own at the door — from an address of its own, so it spends none
 * of the three rooms a day the new-room spec counts on.
 */
test.describe.configure({ mode: 'serial' });

const run = Date.now().toString(36);

/** Each room from an address of its own: three a day is the door's limit. */
let opened = 0;

async function openRoom(
  browser: Browser,
  name: string,
  word: string,
  options: BrowserContextOptions = {},
): Promise<Page> {
  opened += 1;
  const context = await browser.newContext({
    extraHTTPHeaders: { 'CF-Connecting-IP': `10.9.9.${20 + opened}` },
    ...options,
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('start-room').click();
  await page.getByLabel('What to call it').fill(name);
  await page.getByLabel('The word to get in').fill(word);
  await page.getByLabel('Your name').fill('Opener');
  await page.getByTestId('open-room').click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/, { timeout: 20_000 });
  return page;
}

async function comeIn(browser: Browser, word: string, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByLabel('The word').fill(word);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  return page;
}

test('the creator takes a dad out, and his screen goes to the door', async ({ browser }) => {
  const word = `depart remove ${run}`;
  const opener = await openRoom(browser, `Remove Room ${run}`, word);
  const sam = await comeIn(browser, word, 'Sam Removed');
  await expect(opener.getByTestId('connection')).toHaveText('2 here');

  await thisRoom(opener);
  await opener.getByTestId('room-owning').click();
  await opener.getByTestId('remove-who').selectOption({ label: 'Sam Removed' });
  // Armed: the first press says who, the second does it.
  await opener.getByTestId('remove-do').click();
  await expect(opener.getByTestId('remove-do')).toContainText('Sam Removed');
  await opener.getByTestId('remove-do').click();
  // And it says what it could not do: the word still opens the door.
  await expect(opener.getByTestId('remove-done')).toContainText('Sam Removed is out');
  // And he is nobody to pick any more, in either list.
  await expect(
    opener.getByTestId('remove-who').locator('option', { hasText: 'Sam Removed' }),
  ).toHaveCount(0);
  await expect(opener.getByTestId('hand-to')).toHaveCount(0);

  // Sam is at the door, told why, on the phone he was holding.
  await expect(sam.getByTestId('door-out')).toContainText(`Remove Room ${run}`);
  await expect(sam.getByLabel('The word')).toBeVisible();
  // And a reload does not put him back.
  await sam.reload();
  await expect(sam.getByLabel('The word')).toBeVisible();

  await expect(opener.getByTestId('connection')).toHaveText('1 here');
  await opener.context().close();
  await sam.context().close();
});

test('a dad leaves by himself; the creator hands it on first', async ({ browser }) => {
  const word = `depart leave ${run}`;
  const opener = await openRoom(browser, `Leave Room ${run}`, word);
  const sam = await comeIn(browser, word, 'Sam Leaving');

  // The creator cannot walk out on a room with somebody else in it.
  await menu(opener);
  await opener.getByTestId('menu-rooms').click();
  await expect(opener.getByTestId('rooms-leave-do')).toBeDisabled();

  await menu(sam);
  await sam.getByTestId('menu-rooms').click();
  await sam.getByTestId('rooms-leave-do').click();
  await expect(sam.getByTestId('rooms-leave-do')).toContainText(`Yes, leave Leave Room ${run}`);
  await sam.getByTestId('rooms-leave-do').click();
  // His only room: the door, and no "you're no longer in" — he knows.
  await expect(sam.getByLabel('The word')).toBeVisible();
  await expect(sam.getByTestId('door-out')).toHaveCount(0);

  await expect(opener.getByTestId('connection')).toHaveText('1 here');
  await opener.context().close();
  await sam.context().close();
});

test('a phone asleep when he was taken out finds the door when it wakes', async ({ browser }) => {
  // It never heard the `removed` frame — asleep, it was not there to — so
  // all it sees is its socket gone and the next one refused. Without asking
  // the session it would sit on "reconnecting" for ever. The frame is dropped
  // on its way to him here; going offline does not do it, because Chromium's
  // offline mode leaves an open websocket alone.
  const word = `depart asleep ${run}`;
  const opener = await openRoom(browser, `Asleep Room ${run}`, word);

  const context = await browser.newContext();
  await context.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((frame) => {
      if (typeof frame === 'string' && frame.includes('"t":"removed"')) return;
      ws.send(frame);
    });
  });
  const sam = await context.newPage();
  await sam.goto('/');
  await sam.getByLabel('The word').fill(word);
  await sam.getByLabel('Your name').fill('Sam Asleep');
  await sam.getByRole('button', { name: 'Come in' }).click();
  await expect(opener.getByTestId('connection')).toHaveText('2 here');

  await thisRoom(opener);
  await opener.getByTestId('room-owning').click();
  await opener.getByTestId('remove-who').selectOption({ label: 'Sam Asleep' });
  await opener.getByTestId('remove-do').click();
  await opener.getByTestId('remove-do').click();
  await expect(opener.getByTestId('remove-done')).toBeVisible();

  await expect(sam.getByTestId('door-out')).toContainText(`Asleep Room ${run}`, {
    timeout: 30_000,
  });

  await opener.context().close();
  await context.close();
});

test('leaving one of two rooms lands him in the other', async ({ browser }) => {
  const home = `depart home ${run}`;
  const second = `depart second ${run}`;
  const homeOpener = await openRoom(browser, `Home Room ${run}`, home);
  const secondOpener = await openRoom(browser, `Second Room ${run}`, second);

  // One phone, both rooms: in by the door, then the second from "Your rooms".
  const sam = await comeIn(browser, home, 'Sam Two Rooms');
  await menu(sam);
  await sam.getByTestId('menu-rooms').click();
  await sam.getByTestId('other-word').fill(second);
  await sam.getByTestId('other-name').fill('Sam Two Rooms');
  await sam.getByTestId('rooms-join').click();
  await expect(secondOpener.getByTestId('connection')).toHaveText('2 here');

  await menu(sam);
  await sam.getByTestId('menu-rooms').click();
  await sam.getByTestId('rooms-leave-do').click();
  await sam.getByTestId('rooms-leave-do').click();

  // Not the door: the room he still has, as himself.
  await expect(homeOpener.getByTestId('connection')).toHaveText('2 here');
  // Home or the conversation, wherever he last was in it: the room reopens
  // where he left it. What matters is that he is in it, as himself.
  await expect(sam.getByTestId('connection')).toBeVisible();
  await expect(sam.getByLabel('The word')).toHaveCount(0);
  await expect(sam.getByText(`Home Room ${run}`).first()).toBeVisible();
  await expect(secondOpener.getByTestId('connection')).toHaveText('1 here');

  await homeOpener.context().close();
  await secondOpener.context().close();
  await sam.context().close();
});

test('a switch that drops says so, and can be pressed again', async ({ browser }) => {
  const first = `Drop Room ${run}`;
  const second = `Dropped To ${run}`;
  const page = await openRoom(browser, first, `depart drop ${run}`);
  await menu(page);
  await page.getByTestId('menu-rooms').click();
  await page.getByTestId('rooms-start').click();
  await page.getByLabel('What to call it').fill(second);
  await page.getByLabel('The word to get in').fill(`depart other ${run}`);
  await page.getByLabel('Your name').fill('Opener Dropped');
  await page.getByTestId('open-room').click();
  await expect(page.getByRole('heading', { name: second })).toBeVisible({ timeout: 20_000 });

  await page.route('**/api/rooms/switch', (route) => route.abort());
  await menu(page);
  await page.getByTestId('menu-rooms').click();
  const rooms = page.getByTestId('my-rooms');
  const back = rooms.getByTestId('my-room').filter({ hasText: first });
  await back.click();
  await expect(rooms.getByRole('alert')).toHaveText('Couldn’t switch. Try again.');
  await expect(back).toBeEnabled();

  await page.unroute('**/api/rooms/switch');
  await back.click();
  await expect(page.getByRole('heading', { name: first })).toBeVisible({ timeout: 20_000 });

  await page.context().close();
});

test('a list of rooms that did not load says so, and is read again', async ({ browser }) => {
  const page = await openRoom(browser, `Unread Room ${run}`, `depart unread ${run}`);
  // Refused first, then dropped: either way it is a list nobody read.
  let refused = 0;
  let dropped = 0;
  await page.route('**/api/rooms/mine', async (route) => {
    if (refused === 0) {
      refused += 1;
      await route.fulfill({ status: 500, json: { error: 'internal' } });
    } else {
      dropped += 1;
      await route.abort();
    }
  });

  await menu(page);
  await page.getByTestId('menu-rooms').click();
  const rooms = page.getByTestId('my-rooms');
  const said = rooms.getByRole('alert');
  const again = rooms.getByRole('button', { name: 'Try again', exact: true });
  await expect(said).toHaveText('That didn’t load.');
  await expect(rooms.getByTestId('my-room')).toHaveCount(0);

  // The ways into another room do not wait for the list.
  await rooms.getByTestId('other-word').fill('some other word');
  await rooms.getByTestId('other-name').fill('Opener Unread');
  await expect(rooms.getByTestId('rooms-join')).toBeEnabled();
  await expect(rooms.getByTestId('rooms-start')).toBeEnabled();

  await again.click();
  await expect.poll(() => dropped).toBe(1);
  await expect(again).toHaveAttribute('aria-busy', 'false');
  await expect(said).toHaveText('That didn’t load.');

  await page.unroute('**/api/rooms/mine');
  await again.click();
  await expect(rooms.getByTestId('my-room')).toHaveCount(1);
  await expect(rooms.getByTestId('rooms-leave')).toBeVisible();
  await expect(said).toHaveCount(0);
  await expect(rooms.getByTestId('other-word')).toHaveValue('some other word');

  await page.context().close();
});

test('another room that did not open says why, and keeps what he typed', async ({ browser }) => {
  const page = await openRoom(browser, `Why Room ${run}`, `depart why ${run}`);
  // Answered here, never by the Worker: a real failed join would spend the
  // bucket the whole suite shares.
  let answer: { status: number; json: object } | null = null;
  const names: unknown[] = [];
  await page.route('**/api/join', async (route) => {
    names.push(route.request().postDataJSON().displayName);
    if (answer === null) await route.abort();
    else await route.fulfill(answer);
  });

  await menu(page);
  await page.getByTestId('menu-rooms').click();
  const rooms = page.getByTestId('my-rooms');
  const word = rooms.getByTestId('other-word');
  const name = rooms.getByTestId('other-name');
  const said = rooms.getByRole('alert');
  await word.fill('some other word');
  // What he is called in here, ready to send.
  await expect(name).toHaveValue('Opener');

  answer = { status: 429, json: { error: 'too_many_attempts', retryAfterSeconds: 300 } };
  await rooms.getByTestId('rooms-join').click();
  await expect(said).toHaveText('Too many tries. Give it 5 minutes.');

  answer = null;
  await rooms.getByTestId('rooms-join').click();
  await expect(said).toHaveText('Something went wrong. Try again.');

  answer = { status: 403, json: { error: 'bad_code' } };
  await rooms.getByTestId('rooms-join').click();
  await expect(said).toHaveText('That word doesn’t open anything.');

  await expect(word).toHaveValue('some other word');
  await expect(name).toHaveValue('Opener');
  expect(names).toEqual(['Opener', 'Opener', 'Opener']);

  await page.context().close();
});

test('joining another room never makes up a name for him', async ({ browser }) => {
  const page = await openRoom(browser, `Name Room ${run}`, `depart name ${run}`);
  let asked = 0;
  await page.route('**/api/join', async (route) => {
    asked += 1;
    await route.abort();
  });
  // The list is slow, and he is quicker: it must not write over him.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/rooms/mine', async (route) => {
    await held;
    await route.continue();
  });

  await menu(page);
  await page.getByTestId('menu-rooms').click();
  const rooms = page.getByTestId('my-rooms');
  const name = rooms.getByTestId('other-name');
  await expect(name).toHaveValue('');
  await name.fill('Somebody Else');
  release();
  await expect(rooms.getByTestId('my-room')).toHaveCount(1);
  await expect(name).toHaveValue('Somebody Else');

  // Emptied, it stays empty, says so and sends nothing.
  await name.fill('');
  await rooms.getByTestId('other-word').fill('some other word');
  await rooms.getByTestId('rooms-join').click();
  await expect(rooms.getByRole('alert')).toHaveText('Enter your name.');
  await expect(name).toHaveValue('');
  await expect(rooms.getByTestId('other-word')).toHaveValue('some other word');
  expect(asked).toBe(0);

  await page.context().close();
});

test('the creator deletes the room by its name, and nobody can get back in', async ({
  browser,
}) => {
  const word = `depart delete ${run}`;
  const name = `Delete Room ${run}`;
  const opener = await openRoom(browser, name, word);
  const sam = await comeIn(browser, word, 'Sam Deleted');

  await thisRoom(opener);
  await opener.getByTestId('room-owning').click();
  // Nothing to press until the name has been typed.
  await expect(opener.getByTestId('delete-do')).toBeDisabled();

  // The wrong name is refused, and nothing is lost.
  await opener.getByTestId('delete-name').fill('some other room');
  await opener.getByTestId('delete-do').click();
  await opener.getByTestId('delete-do').click();
  await expect(opener.getByRole('alert')).toContainText('isn’t the room’s name');
  await expect(opener.getByTestId('delete-name')).toBeVisible();

  // The right one, armed: the first press says what it will do.
  await opener.getByTestId('delete-name').fill(name.toLowerCase());
  await opener.getByTestId('delete-do').click();
  await expect(opener.getByTestId('delete-do')).toContainText(`delete ${name} for good`);
  await opener.getByTestId('delete-do').click();

  // He is at the door; Sam is too, told he is no longer in it.
  await expect(opener.getByLabel('The word')).toBeVisible({ timeout: 20_000 });
  await expect(sam.getByTestId('door-out')).toContainText(name);

  // And the word opens nothing now. A refused word counts against the door's
  // bucket for its address, and the whole suite shares one; this one is spent
  // from an address of its own so it cannot lock out the specs that follow.
  await sam.context().setExtraHTTPHeaders({ 'CF-Connecting-IP': '10.9.9.200' });
  await sam.getByLabel('The word').fill(word);
  await sam.getByLabel('Your name').fill('Sam Deleted');
  await sam.getByRole('button', { name: 'Come in' }).click();
  await expect(sam.getByTestId('connection')).toHaveCount(0);
  await expect(sam.getByLabel('The word')).toBeVisible();

  await opener.context().close();
  await sam.context().close();
});

for (const [label, lang] of [
  ['English', 'en'],
  ['French', 'fr'],
] as const) {
  test(`a room of one leads with a three-step checklist that fits the small phone (${label})`, async ({
    browser,
  }) => {
    const opener = await openRoom(browser, `Start ${lang} ${run}`, `depart start ${lang} ${run}`, {
      viewport: { width: 390, height: 667 },
    });
    if (lang === 'fr') {
      await opener.evaluate(() => localStorage.setItem('dads.lang', 'fr'));
      await opener.reload();
    }
    await home(opener);
    const row = opener.getByTestId('home-start');
    await expect(row).toBeVisible();
    // Nothing is done in a room just opened: nobody else, no night, no line.
    for (const step of ['home-invite', 'home-start-days', 'home-start-hi']) {
      await expect(opener.getByTestId(step)).toHaveAttribute('data-done', 'no');
    }

    // It fits: the home screen does not scroll, and no step hangs off either edge.
    const fits = await opener.evaluate(() => {
      const home = document.querySelector('.home') as HTMLElement;
      const edge = window.innerWidth;
      const off = [...document.querySelectorAll('[data-testid="home-start"] button')]
        .map((b) => b.getBoundingClientRect())
        .filter((r) => r.left < -1 || r.right > edge + 1 || r.height < 44).length;
      return { scroll: home.scrollHeight - home.clientHeight, off };
    });
    expect(fits).toEqual({ scroll: 0, off: 0 });

    // Saying something ticks the third step; it is read off the room, not stored.
    await talk(opener);
    await opener.getByLabel(lang === 'fr' ? /Dis quelque chose/ : 'Say something').fill('hi');
    await opener.keyboard.press('Enter');
    await expect(opener.getByTestId('line').filter({ hasText: 'hi' })).toBeVisible();
    await home(opener);
    await expect(opener.getByTestId('home-start-hi')).toHaveAttribute('data-done', 'yes');
    await expect(opener.getByTestId('home-start-days')).toHaveAttribute('data-done', 'no');

    await opener.context().close();
  });
}
