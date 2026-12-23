import { expect, test, type Page } from '@playwright/test';
import { night, talk } from './talk';
import { E2E_NIGHT_GROUP } from './global-setup';

// One group, one schedule: these would overwrite each other in parallel.
test.describe.configure({ mode: 'serial' });

test('a dad sets the group’s night and everyone sees it', async ({ browser }) => {
  const marcCtx = await browser.newContext();
  const marc = await marcCtx.newPage();
  await marc.goto('/');
  await marc.getByLabel('The word').fill(E2E_NIGHT_GROUP.code);
  await marc.getByLabel('Your name').fill('Marc');
  await marc.getByRole('button', { name: 'Come in' }).click();
  await expect(marc.getByTestId('connection')).toHaveText(/here$/);
  await talk(marc);

  // A second dad is already in the room, watching.
  const samCtx = await browser.newContext();
  const sam = await samCtx.newPage();
  await sam.goto('/');
  await sam.getByLabel('The word').fill(E2E_NIGHT_GROUP.code);
  await sam.getByLabel('Your name').fill('Sam');
  await sam.getByRole('button', { name: 'Come in' }).click();
  await expect(sam.getByTestId('connection')).toHaveText(/here$/);
  await talk(sam);
  // With no night set the room says nothing about it anywhere.
  await expect(sam.getByTestId('night-soon')).toHaveCount(0);

  // It is set where it is answered: home's card, which is the night.
  await night(marc);
  await marc.getByTestId('night-standing').click();
  await marc.getByLabel('Day').selectOption('4');
  await marc.getByLabel('Time').fill('21:00');
  await marc.getByRole('button', { name: 'Save' }).click();
  await marc.getByRole('button', { name: 'Close', exact: true }).click();
  await talk(marc);

  // Both headers carry it without a reload: "when is it again" should not
  // cost anybody a tap.
  // Asserted on the control, not on its words: what it says depends on how
  // close the night is, and this test runs on every day of the week.
  await expect(marc.getByTestId('night-soon')).toBeVisible();
  await expect(sam.getByTestId('night-soon')).toBeVisible();
  // Sam's screen has it without a reload and without being told in words:
  // the night is a thing the app SHOWS, in the header and on home, and a
  // line saying it had been set was the room narrating its own state.
  await expect(sam.getByTestId('line')).toHaveCount(0);

  // It survives a reload, because it lives in D1 and not in the tab. A reload
  // lands on home, where the night is the first thing on the screen rather
  // than a line in the header — the header does not repeat it there.
  await marc.reload();
  const when = marc.getByTestId('home-when');
  await expect(when).toContainText('Thursday');
  await expect(when).toContainText('21:00');
  await talk(marc);
  await expect(marc.getByTestId('night-soon')).toBeVisible();

  // And the question the standing slot never answered: who is actually
  // coming. Marc says he is, in front of Sam.
  await marc.getByTestId('night-soon').click();
  await marc.getByTestId('rsvp-in').click();
  await expect(marc.getByTestId('rsvp-who')).toContainText('In: Marc');
  // Sam finds out on the night's own screen, live — the answer itself rather
  // than a sentence about somebody having answered.
  await night(sam);
  await expect(sam.getByTestId('rsvp-who')).toContainText('In: Marc', { timeout: 15_000 });

  // Changing his mind rewrites the answer rather than adding a second one.
  await marc.getByTestId('rsvp-out').click();
  await expect(marc.getByTestId('rsvp-who')).toContainText('Can’t: Marc');
  await expect(marc.getByTestId('rsvp-who')).not.toContainText('In: Marc');
  await expect(sam.getByTestId('rsvp-who')).toContainText('Can’t: Marc', { timeout: 15_000 });

  // And the thing the standing slot was always missing: what we are there to
  // talk about. Marc puts one up on Tuesday; it is there on Thursday, and Sam
  // sees it go up without opening anything.
  await marc.getByLabel('Add', { exact: true }).fill('How do you handle bedtime?');
  await marc.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(marc.getByTestId('agenda-item')).toContainText('How do you handle bedtime?');
  await expect(marc.getByTestId('agenda-item')).toContainText('Marc');

  // Sam sees it in his own sheet — which is where the things themselves are,
  // and always was — without touching anything: the sheet has been open in
  // front of him the whole time and keeps up on its own.
  const samsView = sam.getByTestId('agenda-item').filter({ hasText: 'bedtime' });
  await expect(samsView).toBeVisible({ timeout: 15_000 });
  await expect(samsView.getByRole('button', { name: 'Take it back' })).toHaveCount(0);

  // Marc can.
  await marc.getByTestId('agenda-item').getByRole('button', { name: 'Take it back' }).click();
  await expect(marc.getByTestId('agenda-item')).toHaveCount(0);

  await marcCtx.close();
  await samCtx.close();
});

/** A new dad, in the night sheet of the evening the first test set. Marc's
 * answer being there says the sheet has been read. */
async function inTheSheet(page: Page, name: string) {
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_NIGHT_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await night(page);
  const sheet = page.getByTestId('night');
  await expect(sheet.getByTestId('rsvp-who')).toContainText('Marc');
  return sheet;
}

test('an answer that did not save says so, and the next press takes it', async ({ page }) => {
  const sheet = await inTheSheet(page, 'Owen');
  await page.route('**/api/rsvp', (route) => route.fulfill({ status: 500 }));
  await sheet.getByTestId('rsvp-in').click();
  await expect(sheet.getByRole('alert')).toHaveText('Couldn’t save that. Try again.');
  await expect(sheet.getByTestId('rsvp-in')).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet.getByTestId('rsvp-who')).not.toContainText('Owen');

  await page.unroute('**/api/rsvp');
  await sheet.getByTestId('rsvp-in').click();
  await expect(sheet.getByTestId('rsvp-who')).toContainText('In: Owen');
  await expect(sheet.getByRole('alert')).toHaveCount(0);
});

test('a topic that did not save keeps its words', async ({ page }) => {
  const sheet = await inTheSheet(page, 'Pete');
  const field = sheet.getByLabel('Add', { exact: true });
  const add = sheet.getByRole('button', { name: 'Add', exact: true });
  await page.route('**/api/night-item', (route) => route.fulfill({ status: 500 }));
  await field.fill('Who has a tent?');
  await add.click();
  await expect(sheet.getByTestId('agenda').getByRole('alert')).toBeVisible();
  await expect(field).toHaveValue('Who has a tent?');
  await expect(sheet.getByTestId('agenda-item')).toHaveCount(0);

  await page.unroute('**/api/night-item');
  await add.click();
  const topic = sheet.getByTestId('agenda-item').filter({ hasText: 'Who has a tent?' });
  await expect(topic).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(sheet.getByRole('alert')).toHaveCount(0);

  // Off the list again, so the evening is left as it was found.
  await topic.getByRole('button', { name: 'Take it back' }).click();
  await expect(topic).toHaveCount(0);
});

test('a re-read that fails wipes nothing, and the switch says when it did not save', async ({
  page,
}) => {
  const sheet = await inTheSheet(page, 'Quinn');
  // The re-read and the switch are the same address. His own answer is what
  // makes the room ask every open sheet, this one included, to look again.
  await page.route('**/api/night', (route) => route.fulfill({ status: 500 }));
  const reread = page.waitForResponse((r) => r.url().endsWith('/api/night') && r.status() === 500);
  await sheet.getByTestId('rsvp-maybe').click();
  await reread;

  await sheet.getByTestId('night-repeat').click();
  await expect(sheet.getByRole('alert')).toHaveText('Couldn’t save that. Try again.');
  await expect(sheet.getByRole('switch')).toBeChecked();
  // The switch failed after the re-read did, so that one has been handled.
  await expect(sheet.getByTestId('rsvp-who')).toContainText('Quinn');
  await expect(sheet.getByTestId('rsvp-who')).toContainText('Marc');
});
