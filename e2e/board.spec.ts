import { expect, test, type Browser, type Page } from '@playwright/test';
import { menu, talk } from './talk';
import { E2E_BOARD_GROUP } from './global-setup';

// One group, one shared board.
test.describe.configure({ mode: 'serial' });

/**
 * Everything that is not the conversation lives behind the one Menu button.
 *
 * Scoped to the menu because Playwright matches accessible names by substring,
 * and one curated prompt ends "...with no phone in the room?". Anchored regex
 * rather than an exact name: an item with something waiting is called
 * "The week — something waiting", which is exactly what a screen reader should
 * hear, and the label is the prefix.
 */
async function open(page: Page, name: 'The week') {
  await menu(page);
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

/** Shut whatever sheet is open and go back to the conversation. */
async function close(page: Page) {
  await page.getByRole('button', { name: 'Close', exact: true }).click();
}

async function comeIn(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_BOARD_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await talk(page);
  return page;
}

test('a dad checks in and commits, and the others see both', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');
  const sam = await comeIn(browser, 'Sam');

  // A blank week is something waiting, and the menu says so in words on the
  // row itself before he has opened anything.
  await menu(marc);
  await expect(marc.getByTestId('mark-board')).toBeVisible();
  await marc
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: /^The week/ })
    .click();
  await expect(marc.getByTestId('your-week')).toBeVisible();

  // Nobody has posted, so there is nothing to read yet: no roll call of
  // "nothing yet" with his own name in it, under a form he is looking at.
  await expect(marc.getByTestId('board-waiting')).toHaveCount(0);
  await expect(marc.getByTestId('board-row')).toHaveCount(0);

  await marc.getByRole('radio', { name: '2 — hard' }).check();
  await marc.getByLabel('One line about your week').fill('Shouted about shoes.');
  await marc.getByRole('button', { name: 'Save' }).click();
  await expect(
    marc.getByTestId('board-row').filter({ hasText: 'Marc (you)' }).first(),
  ).toContainText('2/5');

  // Now that somebody has, Sam (blank on Marc's board) is named on one line,
  // not given a row of his own saying so.
  await expect(marc.getByTestId('board-waiting')).toContainText(/Nothing yet:.*Sam/);

  // The commitment is the same form and the same button: one Save, and only
  // what actually changed is sent.
  await marc.getByLabel('One thing to try').fill('Phone in the drawer at six');
  await marc.getByRole('button', { name: 'Save' }).click();
  await expect(
    marc.getByTestId('board-row').filter({ hasText: 'Marc (you)' }).first(),
  ).toContainText('Phone in the drawer at six');

  // The conversation heard none of it. The week is a screen, and a line in
  // the room for every check-in and every promise was the room narrating a
  // screen that is one tap away.
  await talk(sam);
  await expect(sam.getByTestId('line')).toHaveCount(0);

  // But Sam's board shows Marc's week, live and without a reload.
  await open(sam, 'The week');
  const marcRow = sam.getByTestId('board-row').filter({ hasText: 'Marc' }).first();
  await expect(marcRow).toContainText('2/5');
  await expect(marcRow).toContainText('Phone in the drawer at six');
  await expect(marcRow).toContainText('trying');

  await marc.context().close();
  await sam.context().close();
});

test('a half-written week survives a look at the weeks before', async ({ browser }) => {
  const pat = await comeIn(browser, 'Pat');
  await open(pat, 'The week');
  await expect(pat.getByTestId('your-week')).toBeVisible();

  await pat.getByLabel('One line about your week').fill('Started a sentence and');
  await pat.getByTestId('board-tab-before').click();
  await expect(pat.getByTestId('your-week')).toBeHidden();
  await pat.getByTestId('board-tab-now').click();
  await expect(pat.getByLabel('One line about your week')).toHaveValue('Started a sentence and');

  await pat.context().close();
});

test('a check-in survives a reload, and the menu still works', async ({ browser }) => {
  // A fresh context is a fresh device, so this is a different dad from the
  // one above — hence a name of his own.
  const dave = await comeIn(browser, 'Dave');
  await open(dave, 'The week');

  await dave.getByRole('radio', { name: '5 — great' }).check();
  await dave.getByLabel('One line about your week').fill('Good week, for once.');
  await dave.getByRole('button', { name: 'Save' }).click();

  const daveRow = dave.getByTestId('board-row').filter({ hasText: 'Dave (you)' }).first();
  await expect(daveRow).toContainText('5/5');

  await dave.reload();
  await open(dave, 'The week');
  await expect(
    dave.getByTestId('board-row').filter({ hasText: 'Dave (you)' }).first(),
  ).toContainText('Good week, for once.');

  // Closing the sheet leaves whatever was behind it — home, after a reload —
  // and the conversation is one tap from there.
  await close(dave);
  await expect(dave.getByTestId('board')).toHaveCount(0);
  await talk(dave);
  await expect(dave.getByLabel('Say something')).toBeVisible();

  await dave.context().close();
});

test('a check-in that did not save says so and keeps his words', async ({ browser }) => {
  const nick = await comeIn(browser, 'Nick');
  await open(nick, 'The week');
  const form = nick.getByTestId('your-week');
  const note = nick.getByLabel('One line about your week');
  const four = nick.getByRole('radio', { name: /^4/ });

  await nick.route('**/api/check-in', (route) => route.fulfill({ status: 500 }));
  await four.check();
  await note.fill('Built the shelf.');
  await nick.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert')).toHaveText('Couldn’t save that. Try again.');
  await expect(note).toHaveValue('Built the shelf.');
  await expect(four).toBeChecked();

  await nick.unroute('**/api/check-in');
  await nick.getByRole('button', { name: 'Save' }).click();
  await expect(
    nick.getByTestId('board-row').filter({ hasText: 'Nick (you)' }).first(),
  ).toContainText('Built the shelf.');
  await expect(form.getByRole('alert')).toHaveCount(0);

  await nick.context().close();
});

test('a commitment that did not save stays, and one that did is sent once', async ({ browser }) => {
  const omar = await comeIn(browser, 'Omar');
  await open(omar, 'The week');
  const form = omar.getByTestId('your-week');
  const note = omar.getByLabel('One line about your week');
  const commitment = omar.getByLabel('One thing to try');
  const save = omar.getByRole('button', { name: 'Save' });

  await omar.route('**/api/commitment', (route) => route.fulfill({ status: 500 }));
  await omar.getByRole('radio', { name: /^4/ }).check();
  await note.fill('Slept, even.');
  await commitment.fill('Home by five on Friday');
  const checkedIn = omar.waitForResponse('**/api/check-in');
  await save.click();
  expect((await checkedIn).ok()).toBe(true);
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(commitment).toHaveValue('Home by five on Friday');
  await expect(note).toHaveValue('Slept, even.');

  // Now it saves, but the board cannot be read again: the form stays, and the
  // next Save must not send the same promise twice (that resets its outcome).
  await omar.unroute('**/api/commitment');
  let promises = 0;
  omar.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/commitment') promises++;
  });
  await omar.route('**/api/board', (route) => route.fulfill({ status: 500 }));
  const reread = omar.waitForResponse('**/api/board');
  await save.click();
  expect((await reread).status()).toBe(500);
  await expect(form.getByRole('alert')).toHaveCount(0);
  await expect(commitment).toHaveValue('Home by five on Friday');

  await omar.unroute('**/api/board');
  await note.fill('Slept, even. Twice.');
  await save.click();
  const row = omar.getByTestId('board-row').filter({ hasText: 'Omar (you)' }).first();
  await expect(row).toContainText('Slept, even. Twice.');
  await expect(row).toContainText('Home by five on Friday');
  expect(promises).toBe(1);

  await omar.context().close();
});

test('an answer about last week that did not save keeps his reflection', async ({ browser }) => {
  const theo = await comeIn(browser, 'Theo');
  // Nobody can make last week's promise through the app today, so the board he
  // reads is given one until his answer has gone through.
  let answered = false;
  await theo.route('**/api/board', async (route) => {
    const response = await route.fetch();
    const board = (await response.json()) as { weeks: { week: string }[] };
    const pending = answered ? null : { week: board.weeks[1]!.week, body: 'Call my brother' };
    await route.fulfill({ response, json: { ...board, pending } });
  });
  await theo.route('**/api/commitment-outcome', (route) =>
    route.fulfill(answered ? { json: {} } : { status: 500 }),
  );
  await open(theo, 'The week');

  const card = theo.getByTestId('how-did-it-go');
  const reflection = card.getByRole('textbox');
  await reflection.fill('He was glad I did');
  await card.getByRole('button').first().click();
  await expect(card.getByRole('alert')).toBeVisible();
  await expect(reflection).toHaveValue('He was glad I did');
  await expect(card.getByRole('button').first()).toBeEnabled();
  await expect(card.getByRole('button').last()).toBeEnabled();

  answered = true;
  await card.getByRole('button').first().click();
  await expect(card).toHaveCount(0);

  await theo.context().close();
});
