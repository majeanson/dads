import { expect, test, type Browser, type Page } from '@playwright/test';
import { E2E_FIND_GROUP } from './global-setup';
import { menu, night, talk } from './talk';

/**
 * Finding a line again.
 *
 * The behaviour that matters: a word he half remembers brings back the line,
 * with who said it; a word nobody said brings back nothing and says so; and
 * the room's own lines never turn up, because they are furniture and would
 * bury the one line he wanted.
 */
test.describe.configure({ mode: 'serial' });

async function comeIn(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_FIND_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  return page;
}

async function say(page: Page, body: string): Promise<void> {
  await page.getByLabel('Say something').fill(body);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByTestId('line').filter({ hasText: body })).toBeVisible();
}

async function openFind(page: Page): Promise<void> {
  await menu(page);
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: /^Find something/ })
    .click();
  await expect(page.getByTestId('find')).toBeVisible();
}

test('a word brings the line back, and a word nobody said brings nothing', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc Finder');
  await talk(marc);
  await say(marc, 'bedtime is the hardest part of the day');
  await say(marc, 'the barbecue was good though');

  await openFind(marc);
  await marc.getByLabel('Find something said').fill('bedtime');

  const found = marc.getByTestId('found');
  await expect(found).toHaveCount(1);
  await expect(found.first()).toContainText('bedtime is the hardest part');
  // Who said it is half the answer.
  await expect(found.first()).toContainText('Marc Finder');

  // And a word nobody said says so rather than showing an empty list.
  await marc.getByLabel('Find something said').fill('kayaking');
  await expect(marc.getByTestId('find-nothing')).toBeVisible();
  await expect(marc.getByTestId('found')).toHaveCount(0);

  await marc.context().close();
});

test('a photograph on a result is shown, not offered to be opened', async ({ browser }) => {
  // The viewer holds the photographs that are in the CONVERSATION, and a
  // result may be older than every line still loaded — so a result's picture
  // goes nowhere. It must therefore not be a button: one that does nothing is
  // still a button to a thumb and to a screen reader.
  const marc = await comeIn(browser, 'Marc Snapshot');
  await talk(marc);
  await marc.setInputFiles('#attach', {
    name: 'kayak.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await say(marc, 'down at the lake with the canoe');

  await openFind(marc);
  await marc.getByLabel('Find something said').fill('canoe');

  const found = marc.getByTestId('found');
  await expect(found).toHaveCount(1);
  await expect(found.first().locator('img')).toBeVisible();
  await expect(found.first().getByTestId('photo')).toHaveCount(0);
  // Named for the man who sent it, as on the line, not for the file
  // (2026-11-02): a screen reader read "kayak dot png".
  await expect(found.first().locator('img')).toHaveAttribute('alt', 'A photo from Marc Snapshot');

  await marc.context().close();
});

test('setting the night leaves nothing in the conversation to find', async ({ browser }) => {
  // This used to prove that search skipped the room's own lines. The room
  // writes none: setting a night is a thing home and the night sheet SHOW,
  // and a line about it was the app narrating its own state back at itself.
  const marc = await comeIn(browser, 'Marc Furniture');
  await night(marc);
  await marc.getByTestId('night-standing').click();
  await marc.getByLabel('Day', { exact: true }).selectOption('4');
  await marc.getByLabel('Time', { exact: true }).fill('21:00');
  await marc.getByRole('button', { name: 'Save' }).click();
  await marc.getByRole('button', { name: 'Close', exact: true }).click();

  // Not in the conversation, and so not in the archive either.
  await talk(marc);
  await expect(marc.getByTestId('line').filter({ hasText: 'Marc Furniture' })).toHaveCount(0);
  await openFind(marc);
  await marc.getByLabel('Find something said').fill('Furniture');
  await expect(marc.getByTestId('find-nothing')).toBeVisible();

  await marc.context().close();
});

test('Mine and Photos narrow a search, and Everyone brings the rest back', async ({ browser }) => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const marc = await comeIn(browser, 'Marc Narrow');
  const sam = await comeIn(browser, 'Sam Narrow');
  await talk(sam);
  await say(sam, 'sandwiches were his idea');
  await talk(marc);
  await say(marc, 'sandwiches for the hike');
  await marc.setInputFiles('#attach', { name: 'hike.png', mimeType: 'image/png', buffer: png });
  await say(marc, 'sandwiches at the top');

  await openFind(marc);
  await marc.getByLabel('Find something said').fill('sandwiches');
  const found = marc.getByTestId('found');
  await expect(found).toHaveCount(3);

  const choose = (name: string) =>
    marc.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true });

  await choose('Mine').click();
  await expect(found).toHaveCount(2);
  await expect(found.filter({ hasText: 'his idea' })).toHaveCount(0);

  await choose('Photos').click();
  await expect(found).toHaveCount(1);
  await expect(found.first()).toContainText('at the top');

  await choose('Everyone').click();
  await expect(found).toHaveCount(3);

  await marc.context().close();
  await sam.context().close();
});

/** The search answers 500 while `down`, and waits while held. */
async function searchFails(page: Page) {
  const way = { down: true, asked: [] as string[], hold: () => {}, release: () => {} };
  let gate = Promise.resolve();
  way.hold = () => {
    gate = new Promise((open) => (way.release = open));
  };
  await page.route('**/api/search?*', async (route) => {
    way.asked.push(new URL(route.request().url()).search);
    const { down } = way;
    await gate;
    // One he has since typed over is aborted, and nobody is there to answer.
    await (down ? route.fulfill({ status: 500 }) : route.continue()).catch(() => {});
  });
  return way;
}

test('a search that failed says so, and asks again for the same words', async ({ browser }) => {
  const rob = await comeIn(browser, 'Rob Retry');
  await talk(rob);
  await say(rob, 'the trampoline needs a new net');
  const way = await searchFails(rob);
  await openFind(rob);

  const find = rob.getByTestId('find');
  const field = find.getByLabel('Find something said', { exact: true });
  const mine = find.getByRole('button', { name: 'Mine', exact: true });
  const again = find.getByRole('button', { name: 'Try again', exact: true });
  await mine.click();
  await field.fill('trampoline');
  await expect(find.getByRole('alert')).toHaveText('That didn’t load.');
  // An alert inside the live region would be read out twice.
  await expect(find.locator('[aria-live] [role="alert"]')).toHaveCount(0);
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // While it asks, it says so instead, and a second press asks nothing more.
  const before = way.asked.length;
  way.hold();
  await again.click();
  await expect(find.getByRole('status')).toHaveText('Looking…');
  await expect(find.getByRole('alert')).toHaveCount(0);
  await again.click();
  way.release();

  // Failed again: the sentence is back, and the button still has the focus.
  await expect(find.getByRole('alert')).toBeVisible();
  await expect(again).toBeFocused();
  expect(way.asked).toHaveLength(before + 1);

  way.down = false;
  await again.click();
  await expect(find.getByTestId('found')).toHaveCount(1);
  await expect(find.getByTestId('found')).toContainText('the trampoline needs a new net');
  await expect(find.getByRole('alert')).toHaveCount(0);
  await expect(again).toHaveCount(0);
  await expect(field).toHaveValue('trampoline');
  await expect(field).toBeFocused();
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  expect(new Set(way.asked)).toEqual(new Set(['?q=trampoline&only=mine']));

  await rob.context().close();
});

test('other words after a failed search are searched, and drop a retry still out', async ({
  browser,
}) => {
  const theo = await comeIn(browser, 'Theo Retyped');
  await talk(theo);
  await say(theo, 'the snowblower will not start');
  await say(theo, 'borrow my wheelbarrow');
  const way = await searchFails(theo);
  await openFind(theo);

  const find = theo.getByTestId('find');
  const field = find.getByLabel('Find something said', { exact: true });
  const found = find.getByTestId('found');
  await field.fill('snowblower');
  await expect(find.getByRole('alert')).toBeVisible();

  // Every alert that appears from here on, however briefly.
  way.hold();
  await find.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(find.getByRole('status')).toHaveText('Looking…');
  await find.evaluate((el) => {
    new MutationObserver(() => {
      if (el.querySelector('[role="alert"]')) el.setAttribute('data-alerted', '');
    }).observe(el, { childList: true, subtree: true });
  });

  way.down = false;
  await field.fill('wheelbarrow');
  await expect.poll(() => way.asked.at(-1)).toBe('?q=wheelbarrow');
  way.release();
  await expect(found).toHaveCount(1);
  await expect(found).toContainText('borrow my wheelbarrow');
  await expect(field).toBeFocused();
  await expect(find).not.toHaveAttribute('data-alerted');

  await theo.context().close();
});

test('a failed search can be asked again in French', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'fr-CA' });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByLabel('Le mot', { exact: true }).fill(E2E_FIND_GROUP.code);
  await page.getByLabel('Ton nom', { exact: true }).fill('Luc Cherche');
  await page.getByRole('button', { name: 'Entre', exact: true }).click();
  await talk(page);
  await page.locator('#say').fill('la glissade est gelée');
  await page.locator('#say').press('Enter');
  await expect(page.getByTestId('line').filter({ hasText: 'la glissade' })).toBeVisible();

  const way = await searchFails(page);
  await menu(page);
  await page.getByRole('button', { name: /^Retrouve quelque chose/ }).click();
  const find = page.getByTestId('find');
  await find.getByLabel('Retrouve ce qui s’est dit', { exact: true }).fill('glissade');
  await expect(find.getByRole('alert')).toHaveText('Ça n’a pas chargé.');
  const again = find.getByRole('button', { name: 'Réessaie', exact: true });
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  way.down = false;
  await again.click();
  await expect(find.getByTestId('found')).toContainText('la glissade est gelée');

  await context.close();
});
