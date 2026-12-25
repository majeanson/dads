import { expect, test, type Browser, type Page } from '@playwright/test';
import { menu, talk } from './talk';
import { E2E_PROMPT_GROUP } from './global-setup';

// One group, one shared prompt pool and one day's question.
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
async function open(page: Page, name: 'Questions' | 'The week' | 'Open the table' | 'Dad night') {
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
  await page.getByLabel('The word').fill(E2E_PROMPT_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await talk(page);
  return page;
}

test('the day’s question is asked, answered, and seen by the others', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');
  const sam = await comeIn(browser, 'Sam');

  // The question is not in the conversation's way: it waits behind the menu,
  // which carries a mark until you have answered it.
  await expect(marc.getByTestId('prompt-card')).toHaveCount(0);
  await expect(marc.getByTestId('mark-menu')).toBeVisible();
  await open(marc, 'Questions');
  await open(sam, 'Questions');

  // Both dads get the same question — it is the group's, not the browser's.
  const question = await marc.getByTestId('prompt-body').textContent();
  expect(question?.length).toBeGreaterThan(10);
  await expect(sam.getByTestId('prompt-body')).toHaveText(question!);

  await marc.getByRole('button', { name: 'Answer', exact: true }).click();
  await marc.getByLabel('Your answer').fill('I shouted about shoes. It was not about shoes.');
  await marc.getByRole('button', { name: 'Answer', exact: true }).click();

  // The answer lands in the conversation, where the others read it.
  await close(sam);
  const answer = sam.getByTestId('line').filter({ hasText: 'It was not about shoes' });
  await expect(answer).toBeVisible();
  await expect(answer).toContainText('answered');
  await expect(marc.getByTestId('prompt-card')).toContainText('You answered');

  await marc.context().close();
  await sam.context().close();
});

test('what the group was asked before is readable, and a dad can add one', async ({ browser }) => {
  const marc = await comeIn(browser, 'Marc');

  await open(marc, 'Questions');

  // Today's question is the screen. What was asked before is behind one row
  // — on a phone it was a scroll past the one question that matters — and
  // the row carries no count while there is nothing behind it.
  await expect(marc.getByTestId('prompt-list')).toHaveCount(0);
  // Behind a row, like what was asked before.
  await expect(marc.getByLabel('A question for the group')).toHaveCount(0);
  await marc.getByTestId('prompt-add-open').click();
  await expect(marc.getByLabel('A question for the group')).toBeVisible();

  // A dad adds one of his own, from today's screen.
  const own = `What are you not saying to your kid? ${Date.now()}`;
  await marc.getByLabel('A question for the group').fill(own);
  // Scoped: the composer's own attach control is also a button, and
  // Playwright matches accessible names by substring.
  await marc.getByTestId('prompt-add').getByRole('button', { name: 'Add', exact: true }).click();
  // And it says so: the field clearing was the only sign, and a dad who
  // missed it added the same question twice and was refused.
  await expect(marc.getByTestId('prompt-added')).toBeVisible();

  await marc.getByTestId('prompt-history').click();
  await expect(marc.getByTestId('prompt-list')).toBeVisible();

  // Not the curated hundred: they are a pool to draw from, not reading
  // material. This group has only ever been asked today's question, so
  // "before" says so in words rather than listing nothing.
  await expect(marc.getByText('Nothing before this week.')).toBeVisible();

  // Today's question is printed once, on the card, and is NOT repeated here.
  await marc.getByTestId('prompt-today').click();
  const question = await marc.getByTestId('prompt-body').textContent();
  await marc.getByTestId('prompt-history').click();
  await expect(marc.getByTestId('prompt-row').filter({ hasText: question! })).toHaveCount(0);

  // His own is here, under the group's questions, with his name on it.
  await expect(marc.getByTestId('prompt-row').filter({ hasText: own })).toBeVisible();
  await expect(marc.getByTestId('prompt-row').filter({ hasText: own })).toContainText('by Marc');

  // It survives a reload, and going back to the room still works. The row
  // does NOT count it: added is not asked, and the daily pick has not
  // reached it yet.
  await marc.reload();
  await open(marc, 'Questions');
  await expect(marc.getByTestId('prompt-history')).not.toContainText(/\d+ asked/);
  await marc.getByTestId('prompt-history').click();
  await expect(marc.getByTestId('prompt-row').filter({ hasText: own })).toBeVisible();
  await close(marc);
  await talk(marc);
  await expect(marc.getByLabel('Say something')).toBeVisible();

  await marc.context().close();
});

test('today’s answers are under today’s question', async ({ browser }) => {
  // The count was the whole of it: "3 answers." and a full stop, with the
  // answers two screens away — close the sheet, walk into the conversation,
  // scroll past whatever has been said since. A question from March expanded
  // to show its answers and today's did not, which is the wrong way round.
  const marc = await comeIn(browser, 'Marc Reader');
  const sam = await comeIn(browser, 'Sam Reader');

  await open(sam, 'Questions');
  await sam.getByRole('button', { name: 'Answer', exact: true }).click();
  await sam.getByLabel('Your answer').fill('bedtime, mostly');
  await sam.getByRole('button', { name: 'Answer', exact: true }).click();
  await close(sam);

  // Marc opens the question and reads it there, without leaving the sheet.
  await open(marc, 'Questions');
  const answers = marc.getByTestId('prompt-answers');
  await expect(answers).toBeVisible({ timeout: 15_000 });
  await expect(answers).toContainText('bedtime, mostly');
  await expect(answers).toContainText('Sam Reader');

  // And the box underneath says what it is, so an answer does not become
  // next week's question.
  await expect(marc.getByTestId('prompt-add')).toContainText('own');

  await marc.context().close();
  await sam.context().close();
});

/** Fail the first call that matches, by method too: two calls share a path. */
async function failOnce(page: Page, url: string, method: 'GET' | 'POST', how: 'drop' | 'refuse') {
  let failed = false;
  await page.route(url, (route) => {
    if (failed || route.request().method() !== method) return route.continue();
    failed = true;
    return how === 'drop' ? route.abort() : route.fulfill({ status: 500 });
  });
}

test('a question that did not save says so, and keeps his words', async ({ browser }) => {
  const dad = await comeIn(browser, 'Dropped Asker');
  await failOnce(dad, '**/api/prompts', 'POST', 'drop');

  await open(dad, 'Questions');
  await dad.getByTestId('prompt-add-open').click();
  const own = `What did the drop take? ${Date.now()}`;
  const field = dad.getByLabel('A question for the group');
  await field.fill(own);
  const form = dad.getByTestId('prompt-add');
  const add = form.getByRole('button', { name: 'Add', exact: true });
  await add.click();

  const alert = form.getByRole('alert');
  await expect(alert).toHaveText('Couldn’t add that. Try again.');
  await expect(field).toHaveValue(own);

  await add.click();
  await expect(dad.getByTestId('prompt-added')).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(field).toHaveValue('');
  await dad.getByTestId('prompt-history').click();
  await expect(dad.getByTestId('prompt-row').filter({ hasText: own })).toHaveCount(1);

  await dad.context().close();
});

test('questions that did not load say so, and can be asked for again', async ({ browser }) => {
  const dad = await comeIn(browser, 'Dropped Reader');
  await failOnce(dad, '**/api/prompt', 'GET', 'drop');
  await failOnce(dad, '**/api/prompts', 'GET', 'refuse');

  await open(dad, 'Questions');
  const sheet = dad.getByRole('dialog');
  const again = sheet.getByRole('button', { name: 'Try again', exact: true });
  await expect(sheet.getByRole('alert')).toHaveText('That didn’t load.');
  await expect(dad.getByTestId('prompt-card')).toHaveCount(0);
  await again.click();
  await expect(dad.getByTestId('prompt-body')).toBeVisible();
  await expect(sheet.getByRole('alert')).toHaveCount(0);

  // What was asked before is a read of its own, with the same way back.
  await dad.getByTestId('prompt-history').click();
  await expect(sheet.getByRole('alert')).toHaveText('That didn’t load.');
  await again.click();
  await expect(dad.getByTestId('prompt-list')).toBeVisible();
  await expect(sheet.getByRole('alert')).toHaveCount(0);

  await dad.context().close();
});

test('answers that did not load say so in their row, and wait to be asked', async ({ browser }) => {
  // A room of his own: its question has to be one he wrote, still unanswered
  // when he picks it, so that it is listed with an answer behind it.
  const run = Date.now();
  const context = await browser.newContext({
    extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.5.1' },
  });
  const dad = await context.newPage();
  await dad.goto('/');
  await dad.getByTestId('start-room').click();
  await dad.getByLabel('What to call it').fill(`Answers Room ${run}`);
  await dad.getByLabel('The word to get in').fill(`answers ${run}`);
  await dad.getByLabel('Your name').fill('Row Reader');
  await dad.getByTestId('open-room').click();
  await expect(dad.getByTestId('connection')).toHaveText(/here$/, { timeout: 20_000 });
  await talk(dad);

  const own = 'Which row went quiet?';
  await open(dad, 'Questions');
  await dad.getByTestId('prompt-add-open').click();
  await dad.getByLabel('A question for the group').fill(own);
  await dad.getByTestId('prompt-add').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dad.getByTestId('prompt-added')).toBeVisible();
  await dad.getByTestId('prompt-choose').click();
  await dad.getByTestId('prompt-choice').filter({ hasText: own }).click();
  await expect(dad.getByTestId('prompt-body')).toHaveText(own);
  await dad.getByRole('button', { name: 'Answer', exact: true }).click();
  await dad.getByLabel('Your answer').fill('the one in the middle');
  await dad.getByRole('button', { name: 'Answer', exact: true }).click();
  await expect(dad.getByTestId('prompt-answers')).toContainText('the one in the middle');
  await close(dad);

  let asked = 0;
  dad.on('request', (r) => {
    if (r.url().includes('/api/prompt-answers')) asked += 1;
  });
  await failOnce(dad, '**/api/prompt-answers?*', 'GET', 'drop');

  // The count on the row comes from the archive, written just after the line
  // is sent out: open the list until it has it.
  const row = dad.getByTestId('prompt-row').filter({ hasText: own });
  await expect(async () => {
    await open(dad, 'Questions');
    await dad.getByTestId('prompt-history').click();
    try {
      await expect(row).toContainText('1 answer', { timeout: 2_000 });
    } catch (err) {
      await close(dad);
      throw err;
    }
  }).toPass({ timeout: 20_000 });

  const question = row.getByRole('button', { name: own });
  await question.click();
  await expect(row.getByRole('alert')).toHaveText('That didn’t load.');
  // It waits for him: nothing asks again by itself.
  await dad.waitForTimeout(500);
  expect(asked).toBe(1);
  await expect(row.getByRole('alert')).toBeVisible();

  await row.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(row).toContainText('the one in the middle');
  await expect(row.getByRole('alert')).toHaveCount(0);

  // What loaded is kept: closing the row and opening it asks nothing.
  await question.click();
  await question.click();
  await expect(row).toContainText('the one in the middle');
  expect(asked).toBe(2);

  await context.close();
});
