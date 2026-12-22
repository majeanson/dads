import { expect, test, type Browser, type Page } from '@playwright/test';
import { menu, talk } from './talk';
import { E2E_TABLE_GROUP } from './global-setup';

// One group, one table.
test.describe.configure({ mode: 'serial' });

/**
 * A stand-in for jaffre, served from jaffre's own origin so the bridge's
 * origin check is exercised rather than bypassed.
 *
 * The real jaffre is deliberately not part of this suite: how the table plays
 * is jaffre's to test, and framing a live third-party site would make these
 * runs depend on the network. What dads owns is the link it builds and what it
 * does with what the table says.
 *
 * It speaks twice — once on load, once a second later — because the frame can
 * be ready before the room's socket is, and because two identical events
 * arriving is exactly the case the room has to collapse.
 */
const STUB_TABLE = `<!doctype html><meta charset="utf-8"><h1>stub table</h1>
<script>
  const say = () => parent.postMessage({ v: 1, t: 'game-started' }, '*');
  say();
  setTimeout(say, 1000);
</script>`;

/** A table that loads and then says nothing at all. */
const MUTE_TABLE = '<!doctype html><meta charset="utf-8"><h1>a table that says nothing</h1>';

/** A table where Marc has let his turn sit. */
const SLOW_TABLE = `<!doctype html><meta charset="utf-8"><h1>a table with a slow player</h1>
<script>
  parent.postMessage({ v: 1, t: 'ready' }, '*');
  setTimeout(() => parent.postMessage({ v: 1, t: 'turn', name: 'Marc', seconds: 20 }, '*'), 500);
</script>`;

/**
 * Everything that is not the conversation lives behind the one Menu button.
 *
 * Scoped to the menu because Playwright matches accessible names by substring,
 * and one curated prompt ends "...with no phone in the room?". Anchored regex
 * rather than an exact name: an item with something waiting is called
 * "The week — something waiting", which is exactly what a screen reader should
 * hear, and the label is the prefix.
 */
async function open(page: Page, name: 'Questions' | 'The week' | 'Open the table' | 'Dad night') {
  await menu(page);
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

async function comeIn(browser: Browser, name: string, body = STUB_TABLE): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('https://jaffre.marcportal.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body }),
  );
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_TABLE_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await talk(page);
  return page;
}

test('the group gets its own table, addressed to the dad by name', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');

  // The table is not there until it is asked for, at any width: an evening
  // starts as a conversation.
  await expect(marc.getByTestId('table').locator('iframe')).toBeHidden();

  await open(marc, 'Open the table');
  const frame = marc.getByTestId('table').locator('iframe');
  await expect(frame).toBeVisible();

  const src = await frame.getAttribute('src');
  expect(src).toMatch(/#room\/e2e-table-[0-9a-f]{6}$/);
  expect(src).toContain('name=Marc');
  expect(src).toContain('from=dads');

  // And a way out to its own tab, which must not carry his name with it.
  const out = marc.getByRole('link', { name: /own tab/i });
  await expect(out).toHaveAttribute('href', /from=dads/);
  await expect(out).not.toHaveAttribute('href', /name=/);

  // Wide, the conversation is still there beside it.
  await expect(marc.getByLabel('Say something')).toBeVisible();

  await marc.context().close();
});

test('what the table says stays at the table', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');
  const sam = await comeIn(browser, 'Sam');

  // Both open the table, so both frames relay the stub's events.
  //
  // None of it becomes a line. On an evening of cards that was a sentence
  // every couple of minutes, in the room where the dads are trying to talk,
  // about a game that is on the screen beside them. The frame still carries
  // one thing: a turn left sitting nudges the phone of the dad it is about,
  // which is the test below.
  await open(sam, 'Open the table');
  await open(marc, 'Open the table');
  await expect(marc.getByTestId('table').locator('iframe')).toBeVisible();
  // The stub speaks again a second in; let it.
  await marc.waitForTimeout(1500);
  await expect(sam.getByTestId('line')).toHaveCount(0);
  await expect(marc.getByTestId('line')).toHaveCount(0);

  await marc.context().close();
  await sam.context().close();
});

test('on a phone the table takes the room’s place, and gives it back', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 400, height: 780 } });
  const page = await context.newPage();
  await page.route('https://jaffre.marcportal.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: STUB_TABLE }),
  );
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_TABLE_GROUP.code);
  await page.getByLabel('Your name').fill('Phone');
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await talk(page);

  // No room for both, so the room is what you see and the table is offered.
  await expect(page.getByLabel('Say something')).toBeVisible();
  await expect(page.getByTestId('table').locator('iframe')).toBeHidden();

  await open(page, 'Open the table');
  await expect(page.getByTestId('table').locator('iframe')).toBeVisible();
  await expect(page.getByLabel('Say something')).toBeHidden();

  // And the table hands the room back from its own head, without a trip
  // through the menu.
  await page.getByTestId('table').getByRole('button', { name: 'Close the table' }).click();
  await expect(page.getByLabel('Say something')).toBeVisible();
  await expect(page.getByTestId('table').locator('iframe')).toBeHidden();

  // The header keeps a way back: minimise and restore are one button, and the
  // frame stays mounted so a game in progress is not restarted.
  const toggle = page.getByTestId('table-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.getByTestId('table').locator('iframe')).toBeVisible();
  await expect(page.getByLabel('Say something')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page.getByLabel('Say something')).toBeVisible();

  await context.close();
});

test('a table that never speaks offers a way out', async ({ browser }) => {
  // What a browser that refuses a third-party frame its storage looks like
  // from out here. Nothing about it is detectable across origins, so the only
  // honest signal is silence.
  const page = await comeIn(browser, 'Quiet', MUTE_TABLE);
  await open(page, 'Open the table');

  // Nothing is claimed early: the frame may simply be slow.
  await expect(page.getByTestId('table-silent')).toHaveCount(0);

  // The notice sits ABOVE the frame rather than replacing it — the table may
  // be perfectly usable and just mute.
  await expect(page.getByTestId('table-silent')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('table').locator('iframe')).toBeVisible();
  await expect(
    page.getByTestId('table-silent').getByRole('link', { name: /own tab/i }),
  ).toBeVisible();

  await page.context().close();
});

test('a turn left sitting is said beside the table, never in the room', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc', SLOW_TABLE);
  await open(marc, 'Open the table');

  // In the panel's own head, with the countdown.
  await expect(marc.getByTestId('table-note')).toContainText('Marc’s turn');
  await expect(marc.getByTestId('table-note')).toContainText(/\d+s/);

  // And not as a line: a man's turn sitting for twenty seconds every hand
  // would be furniture in the conversation.
  await marc.waitForTimeout(800);
  await expect(marc.getByTestId('line').filter({ hasText: /turn/ })).toHaveCount(0);

  await marc.context().close();
});

test('a new table clears it for everybody at once', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');
  const sam = await comeIn(browser, 'Sam');
  await open(marc, 'Open the table');
  await open(sam, 'Open the table');

  const frameOf = (page: Page) => page.getByTestId('table').locator('iframe');
  const before = await frameOf(marc).getAttribute('src');

  // It asks first: a game in progress ends for everyone at the table.
  const again = marc.getByTestId('table-new');
  await again.click();
  await expect(again).toHaveText(/for everyone/);
  await expect(frameOf(marc)).toHaveAttribute('src', before!);
  await again.click();

  // Both frames move to the same fresh room, each still carrying its own name.
  await expect(frameOf(marc)).toHaveAttribute('src', /#room\/e2e-table-[0-9a-f]{6}$/);
  const moved = await frameOf(marc).getAttribute('src');
  const code = moved!.split('#room/')[1];
  await expect(frameOf(sam)).toHaveAttribute('src', new RegExp(`#room/${code}$`));
  await expect(frameOf(sam)).toHaveAttribute('src', /name=Sam/);

  await marc.context().close();
  await sam.context().close();
});

test('a line sent beside the table lands in sight', async ({ browser }) => {
  // Wide, the conversation stays on the screen beside the frame, but it does
  // not count as being watched, and the line that came back was left below.
  const page = await comeIn(browser, 'Beside');
  await open(page, 'Open the table');
  await expect(page.getByTestId('table').locator('iframe')).toBeVisible();

  const gap = () =>
    page.evaluate(() => {
      const list = document.querySelector('ol.lines')!;
      return Math.round(list.scrollHeight - list.scrollTop - list.clientHeight);
    });
  for (let i = 0; i < 20; i++) {
    const words = `beside ${String(i).padStart(2, '0')}`;
    await page.getByLabel('Say something').fill(words);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByTestId('line').filter({ hasText: words })).toBeVisible();
  }
  await expect.poll(gap).toBeLessThan(4);

  await page.context().close();
});

/** How often the app asked for the table, and how often the frame was loaded. */
function counting(page: Page) {
  const seen = { table: 0, frame: 0, health: 0 };
  page.on('request', (request) => {
    const { origin, pathname } = new URL(request.url());
    if (origin === 'https://jaffre.marcportal.com') seen.frame += 1;
    else if (pathname === '/api/table') seen.table += 1;
    else if (pathname === '/api/health') seen.health += 1;
  });
  return seen;
}

test('a table that could not be reached is asked for again by hand', async ({ browser }) => {
  const page = await comeIn(browser, 'Retry');
  const seen = counting(page);
  await page.route('**/api/table', (route) => route.fulfill({ status: 500 }));
  await open(page, 'Open the table');

  const table = page.getByTestId('table');
  const again = table.getByRole('button', { name: 'Try again', exact: true });
  await expect(table.getByRole('alert')).toBeVisible();
  await expect(again).toHaveAttribute('aria-busy', 'false');
  expect(seen.table).toBe(1);

  // Still down, and slow about it: a second press while it asks is nothing.
  await page.unroute('**/api/table');
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/table', async (route) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await again.click();
  await expect(again).toHaveAttribute('aria-busy', 'true');
  await again.click();
  answer();
  await expect(again).toHaveAttribute('aria-busy', 'false');
  await expect(table.getByRole('alert')).toBeVisible();
  expect(seen.table).toBe(2);

  await page.unroute('**/api/table');
  await again.click();
  await expect(table.locator('iframe')).toBeVisible();
  await expect(table.getByRole('alert')).toHaveCount(0);

  await page.context().close();
});

test('reopening a table that could not be reached asks again', async ({ browser }) => {
  const page = await comeIn(browser, 'Reopen');
  await page.route('**/api/table', (route) => route.fulfill({ status: 500 }));
  await open(page, 'Open the table');

  const table = page.getByTestId('table');
  await expect(table.getByRole('alert')).toBeVisible();
  await table.getByRole('button', { name: 'Close the table' }).click();
  await expect(table).toBeHidden();

  await page.unroute('**/api/table');
  await page.getByTestId('table-toggle').click();
  await expect(table.locator('iframe')).toBeVisible();

  await page.context().close();
});

test('reopening a table that loaded asks for nothing', async ({ browser }) => {
  const page = await comeIn(browser, 'Keeper');
  const seen = counting(page);
  await open(page, 'Open the table');

  const table = page.getByTestId('table');
  await expect(table.locator('iframe')).toBeVisible();
  await expect(page.frameLocator('iframe[title="Jaffre"]').getByText('stub table')).toBeVisible();
  const before = { ...seen };
  expect(before.table).toBe(1);

  await table.getByRole('button', { name: 'Close the table' }).click();
  await expect(table).toBeHidden();
  await page.getByTestId('table-toggle').click();
  await expect(table.locator('iframe')).toBeVisible();

  // A request of our own, after: anything the reopening asked for came first.
  await page.evaluate(() => fetch('/api/health').then(() => undefined));
  await expect.poll(() => seen.health).toBe(1);
  expect(seen.table).toBe(before.table);
  expect(seen.frame).toBe(before.frame);

  await page.context().close();
});
