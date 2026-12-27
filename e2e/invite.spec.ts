import { expect, test, type Page } from '@playwright/test';
import { device, invite, talk } from './talk';
import { E2E_INVITE_GROUP } from './global-setup';

// One group, and the first test counts who is in it.
test.describe.configure({ mode: 'serial' });

/**
 * Asking for a link, failing until `down` is taken off. `hold` keeps the next
 * answers waiting until `release`; `asked` counts the asks.
 */
async function linksFail(page: Page, path: '/api/invite' | '/api/link') {
  let gate = Promise.resolve();
  let open = () => {};
  const way = {
    down: true,
    asked: 0,
    hold: () => {
      gate = new Promise<void>((resolve) => {
        open = resolve;
      });
    },
    release: () => open(),
  };
  await page.route(`**${path}`, async (route) => {
    way.asked += 1;
    await gate;
    await (way.down ? route.fulfill({ status: 500 }) : route.continue());
  });
  return way;
}

test('a dad sends a link, and the man who follows it never sees the code', async ({ browser }) => {
  const first = await browser.newContext();
  const marc = await first.newPage();

  await marc.goto('/');
  await marc.getByLabel('The word').fill(E2E_INVITE_GROUP.code);
  await marc.getByLabel('Your name').fill('Marc');
  await marc.getByRole('button', { name: 'Come in' }).click();
  await expect(marc.getByTestId('connection')).toHaveText(/here$/);
  await invite(marc);
  const link = await marc.getByTestId('invite-link').inputValue();
  expect(link).toMatch(/\/i\/[A-Za-z0-9_-]{32,}$/);

  // What a chat app unfurls from it: a crawler runs no script, so the room's
  // name has to be in the HTML the link itself serves — and a link that
  // opens nothing gets the plain preview, so a guess learns nothing.
  const unfurled = await (await first.request.get(link)).text();
  // Exactly one title: a crawler takes the first, and the shell's own "dads"
  // used to sit ahead of the room's name.
  expect(unfurled.match(/property="og:title"/g)).toHaveLength(1);
  // And one description: the shell has its own, which the invite replaces.
  expect(unfurled.match(/name="description"/g)).toHaveLength(1);
  expect(unfurled).not.toContain('somewhere to talk, and a table to sit at');
  expect(unfurled).toContain(`<meta property="og:title" content="${E2E_INVITE_GROUP.name}" />`);
  expect(unfurled).toContain('/og.png');
  expect(unfurled).toContain('<div id="root">');
  const made = new URL(link);
  const nothing = await (await first.request.get(`${made.origin}/i/${'x'.repeat(43)}`)).text();
  expect(nothing.match(/property="og:title"/g)).toHaveLength(1);
  expect(nothing.match(/name="description"/g)).toHaveLength(1);
  expect(nothing).toContain('<meta property="og:title" content="dads" />');
  expect(nothing).not.toContain(E2E_INVITE_GROUP.name);

  // A fresh browser is a stranger: no cookie, no device token, no code.
  const second = await browser.newContext();
  const sam = await second.newPage();
  await sam.goto(link);

  await expect(sam.getByLabel('Your name')).toBeVisible();
  await expect(sam.getByLabel('The word')).toHaveCount(0);
  // And the token is off the address bar before he has typed anything: it is
  // a credential, and it has no business in a screenshot of the door.
  expect(new URL(sam.url()).pathname).toBe('/');

  await sam.getByLabel('Your name').fill('Sam');
  await sam.getByRole('button', { name: 'Come in' }).click();

  await expect(sam.getByTestId('connection')).toHaveText(/here$/);

  await talk(sam);
  await expect(marc.getByTestId('connection')).toHaveText('2 here');

  await first.close();
  await second.close();
});

test('a dead link says so, and gives back the word field', async ({ browser }) => {
  // A failed join spends the join bucket: an address of its own, so the
  // specs after this one can still come in.
  const context = await browser.newContext();
  await context.setExtraHTTPHeaders({ 'CF-Connecting-IP': '10.9.7.1' });
  const page = await context.newPage();
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const token = Array.from({ length: 43 }, () =>
    alphabet.charAt(Math.floor(Math.random() * alphabet.length)),
  ).join('');
  await page.goto(`/i/${token}`);

  const door = page.getByRole('main');
  await expect(door.getByLabel('The word', { exact: true })).toHaveCount(0);
  await door.getByLabel('Your name', { exact: true }).fill('Dead Link Dad');
  await door.getByRole('button', { name: 'Come in', exact: true }).click();

  await expect(door.getByRole('alert')).toHaveText(/That link doesn’t work any more/);
  await expect(door.getByLabel('The word', { exact: true })).toBeVisible();
  // His name is still there, and the door is the ordinary one again.
  await expect(door.getByLabel('Your name', { exact: true })).toHaveValue('Dead Link Dad');
  await expect(door.getByTestId('start-room')).toBeVisible();

  await context.close();
});

test('an invite link that could not be made is asked for again in place', async ({ browser }) => {
  const context = await browser.newContext({
    extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.7.2' },
  });
  const page = await context.newPage();
  const way = await linksFail(page, '/api/invite');
  await page.goto('/');
  await page.getByLabel('The word', { exact: true }).fill(E2E_INVITE_GROUP.code);
  await page.getByLabel('Your name', { exact: true }).fill('Ivan Invite');
  await page.getByRole('button', { name: 'Come in', exact: true }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await invite(page);

  const sheet = page.getByRole('dialog');
  const again = sheet.getByRole('button', { name: 'Try again', exact: true });
  await expect(sheet.getByRole('alert')).toHaveText('Couldn’t make a link. Try again.');
  expect((await again.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  // While it asks, it says so instead, and a second press asks nothing more.
  way.hold();
  await again.click();
  await expect(sheet.getByRole('status')).toHaveText('Making a link…');
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await again.click();
  way.release();

  // Failed again: the sentence is back, and the button still has the focus.
  await expect(sheet.getByRole('alert')).toBeVisible();
  await expect(again).toBeFocused();
  expect(way.asked).toBe(2);

  way.down = false;
  await again.click();
  await expect(sheet.getByTestId('invite-link')).toHaveValue(/\/i\/[A-Za-z0-9_-]{32,}$/);
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await expect(again).toHaveCount(0);
  await expect(sheet.getByTestId('invite-link')).toBeFocused();

  // Held until the sheet has settled, an ordinary first load takes no focus.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  way.hold();
  await invite(page);
  await expect(sheet.getByText('Making a link…', { exact: true })).toBeVisible();
  way.release();
  await expect(sheet.getByTestId('invite-link')).toBeVisible();
  await expect(sheet.getByTestId('invite-link')).not.toBeFocused();

  await context.close();
});

test('a device link that could not be made leaves the code form, and is asked for again', async ({
  browser,
}) => {
  const context = await browser.newContext({
    extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.7.3' },
  });
  const page = await context.newPage();
  const way = await linksFail(page, '/api/link');
  await page.goto('/');
  await page.getByLabel('The word', { exact: true }).fill(E2E_INVITE_GROUP.code);
  await page.getByLabel('Your name', { exact: true }).fill('Dev Device');
  await page.getByRole('button', { name: 'Come in', exact: true }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await device(page);
  await page.getByTestId('settings-link').click();

  const sheet = page.getByRole('dialog');
  const again = sheet.getByRole('button', { name: 'Try again', exact: true });
  const code = sheet.getByLabel('Code from the new device', { exact: true });
  await expect(sheet.getByRole('alert')).toHaveText('Couldn’t make a link. Try again.');
  await expect(code).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Let it in', exact: true })).toBeVisible();

  // He asks again and goes to the code while it is out: the link comes
  // without taking the field from under him, or what he typed in it.
  way.down = false;
  way.hold();
  await again.click();
  await expect(sheet.getByRole('status')).toHaveText('Making a link…');
  await code.fill('ABCD');
  way.release();
  await expect(sheet.getByTestId('device-link')).toHaveValue(/#link=[A-Za-z0-9_-]{32,}$/);
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await expect(code).toHaveValue('ABCD');
  await expect(code).toBeFocused();
  expect(way.asked).toBe(2);

  await context.close();
});

test('both links say they failed in French, and come back', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'fr-CA',
    extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.7.4' },
  });
  const page = await context.newPage();
  const invites = await linksFail(page, '/api/invite');
  const devices = await linksFail(page, '/api/link');
  await page.goto('/');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByLabel('Le mot', { exact: true }).fill(E2E_INVITE_GROUP.code);
  await page.getByLabel('Ton nom', { exact: true }).fill('Fred Lien');
  await page.getByRole('button', { name: 'Entre', exact: true }).click();
  await expect(page.getByTestId('connection')).toBeVisible();

  const sheet = page.getByRole('dialog');
  const again = sheet.getByRole('button', { name: 'Réessaie', exact: true });

  await invite(page);
  await expect(sheet.getByRole('alert')).toHaveText('Le lien n’a pas marché. Réessaie.');
  invites.down = false;
  await again.click();
  await expect(sheet.getByTestId('invite-link')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  await device(page);
  await page.getByTestId('settings-link').click();
  await expect(sheet.getByRole('alert')).toHaveText('Pas pu faire un lien. Réessaie.');
  await expect(sheet.getByLabel('Code du nouvel appareil', { exact: true })).toBeVisible();
  devices.down = false;
  await again.click();
  await expect(sheet.getByTestId('device-link')).toBeFocused();

  await context.close();
});

test('a link sent in French unfurls in French, and opens a French door', async ({ browser }) => {
  // The preview speaks the sender's language, not both — and his friend,
  // on a phone that has never chosen and is set to English, lands on the
  // door in the same language the link was sent in.
  const first = await browser.newContext({ locale: 'fr-CA' });
  const luc = await first.newPage();
  await luc.goto('/');
  await luc.getByRole('button', { name: 'FR', exact: true }).click();
  await luc.getByLabel('Le mot').fill(E2E_INVITE_GROUP.code);
  await luc.getByLabel('Ton nom').fill('Luc Invite');
  await luc.getByRole('button', { name: 'Entre' }).click();
  await expect(luc.getByTestId('connection')).toBeVisible();
  await invite(luc);
  const link = await luc.getByTestId('invite-link').inputValue();

  const unfurled = await (await first.request.get(link)).text();
  expect(unfurled).toContain('T’es invité.');
  expect(unfurled).not.toContain('invited');
  expect(unfurled).toContain('/og-fr.png');
  expect(unfurled).toMatch(/<html[^>]* lang="fr"/);

  const second = await browser.newContext({ locale: 'en-US' });
  const guy = await second.newPage();
  await guy.goto(link);
  await expect(guy.getByLabel('Ton nom')).toBeVisible();
  // And it stays his language once he is in, reload and all.
  await guy.getByLabel('Ton nom').fill('Guy Invite');
  await guy.getByRole('button', { name: 'Entre' }).click();
  await expect(guy.getByTestId('connection')).toBeVisible();
  await guy.reload();
  await expect(guy.getByTestId('home-go')).toContainText('Va jaser');

  await first.close();
  await second.close();
});
