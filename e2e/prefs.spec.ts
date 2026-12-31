import { expect, test, type Browser, type Page } from '@playwright/test';
import { canBeReminded, device, home, menu, settings, talk, thisRoom, you } from './talk';
import { E2E_PREFS_GROUP } from './global-setup';

// One group, and each test brings its own dad.
test.describe.configure({ mode: 'serial' });

async function comeIn(page: Page, name: string) {
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_PREFS_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await talk(page);
}

test('a dad reads the room in French, and it stays French', async ({ page }) => {
  await comeIn(page, 'Marc');

  await device(page);
  await page.getByRole('button', { name: 'FR', exact: true }).click();

  // The whole app turns over: the sheet he is standing in, home behind it,
  // and the conversation and its menu behind that.
  await expect(page.getByTestId('settings-leaf-device')).toContainText('Sur cet appareil');
  await expect(page.getByTestId('leaf-back')).toHaveText('Réglages');
  await page.getByRole('button', { name: 'Ferme', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Réglages' })).toBeVisible();
  await expect(page.getByTestId('connection')).toHaveText(/ici$/);
  await talk(page);
  await menu(page);
  await expect(page.getByRole('button', { name: 'Ouvre la table' })).toBeVisible();
  await page.getByRole('button', { name: 'Ferme', exact: true }).click();
  await expect(page.getByLabel('Dis quelque chose')).toBeVisible();

  // Including the page's own language, which is what a screen reader and a
  // spellchecker both read.
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr');

  // It survives a reload: the choice is the device's, not the tab's.
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr');
  await expect(page.getByTestId('connection')).toHaveText(/ici$/);
  await talk(page);

  // And back again.
  await home(page);
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByTestId('settings-device').click();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.getByTestId('settings-leaf-device')).toContainText('On this device');
});

test('settings is a short list, and each row is a leaf with a way back', async ({ page }) => {
  // Marc, 2026-11-02: "arrange settings differently so it's less cluttered".
  await comeIn(page, 'Lee Leaf');
  await settings(page);
  const list = page.getByTestId('settings');

  // Four rows and the quiet line, and nothing else: no field, no switch.
  for (const row of [
    'settings-you',
    'settings-invite',
    'settings-room',
    'settings-device',
    'settings-sign-out',
  ]) {
    await expect(list.getByTestId(row)).toBeVisible();
  }
  await expect(list.getByRole('button')).toHaveCount(5);
  await expect(list.getByRole('switch')).toHaveCount(0);
  await expect(list.getByRole('textbox')).toHaveCount(0);
  // Each row says what is behind it.
  await expect(list.getByTestId('settings-you')).toContainText('Lee Leaf');
  await expect(list.getByTestId('settings-you-summary')).toContainText('Shades');
  await expect(list.getByTestId('settings-room-summary')).toHaveText(
    'Questions · The week · The table',
  );
  await expect(list.getByTestId('settings-device-summary')).toHaveText('EN');

  // Each leaf holds what it is about, and the way back is the list again,
  // with the row he left by under his finger (and the focus).
  for (const [row, leaf, inside] of [
    ['settings-you', 'settings-leaf-you', 'my-name'],
    ['settings-room', 'settings-leaf-room', 'room-questions'],
    ['settings-device', 'settings-leaf-device', 'text-size'],
  ] as const) {
    await page.getByTestId(row).click();
    await expect(page.getByTestId(leaf)).toBeVisible();
    await expect(page.getByTestId(inside)).toBeVisible();
    await expect(list).toHaveCount(0);
    await expect(page.getByTestId('leaf-back')).toBeFocused();
    await page.getByTestId('leaf-back').click();
    await expect(list).toBeVisible();
    await expect(page.getByTestId(row)).toBeFocused();
  }

  // What he picks in a leaf is what the row then says.
  await page.getByTestId('settings-device').click();
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.getByTestId('text-size').getByRole('button', { name: 'Large', exact: true }).click();
  await page.getByTestId('leaf-back').click();
  await expect(list.getByTestId('settings-device-summary')).toHaveText('EN · Dark · Large text');

  // The phone's back button (Android: Chromium is not an iPhone, so the
  // layers are on) goes from a leaf to the list, and the sheet stays open;
  // once more and the sheet goes.
  await page.getByTestId('settings-room').click();
  await expect(page.getByTestId('settings-leaf-room')).toBeVisible();
  await page.goBack();
  await expect(list).toBeVisible();
  await expect(page.getByTestId('settings-leaf-room')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('main.room')).toHaveAttribute('data-view', 'home');
});

test('a dad asks for dark, and gets dark', async ({ page }) => {
  await comeIn(page, 'Sam');

  // Nothing is stamped on the page until he asks: the phone decides.
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();

  await device(page);
  await page.getByRole('button', { name: 'Dark' }).click();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

  // The page really is dark, not just labelled dark.
  const dark = await page.evaluate(() =>
    getComputedStyle(document.body).backgroundColor.replace(/\s/g, ''),
  );
  // --bg, dark. Pinned as a value rather than "not white": the theme-color
  // metas and the manifest carry the same hex by hand, and a palette change
  // that misses one of them is exactly what this is here to catch.
  expect(dark).toBe('rgb(18,19,20)');

  // Stamped before the first paint by the shell's own script, so there is no
  // white flash on the way into the room — not after React has mounted.
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await talk(page);

  // Handing it back to the phone takes the stamp off again.
  await device(page);
  await page.getByRole('button', { name: 'Follow the phone' }).click();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
});

test('a dad makes the words bigger, and they stay bigger', async ({ page }) => {
  // Marc asked (2026-11-01): older eyes, and a home-screen app that ignores
  // the phone's own text size. Nothing is stamped until he asks.
  await comeIn(page, 'Ted Text');
  const root = page.locator('html');
  await expect(root).not.toHaveAttribute('data-text');
  await page.getByLabel('Say something').fill('bigger words for old eyes, line 01');
  await page.getByRole('button', { name: 'Send' }).click();
  const line = page.getByTestId('line').filter({ hasText: 'bigger words for old eyes' });
  await expect(line).toBeVisible();
  const before = (await line.boundingBox())!.height;

  await device(page);
  const sizes = page.getByTestId('text-size');
  await sizes.getByRole('button', { name: 'Larger', exact: true }).click();
  await expect(sizes.getByRole('button', { name: 'Larger', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(root).toHaveAttribute('data-text', 'larger');
  // The root's size is what every rem in the app is measured in.
  const rootSize = () => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  expect(await rootSize()).toBe('20px');

  // The conversation grew with it.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await talk(page);
  await expect.poll(async () => (await line.boundingBox())!.height).toBeGreaterThan(before);

  // Stamped before the first paint by the shell's own script, so the room
  // never paints small and then jumps.
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.text)).toBe('larger');
  expect(await rootSize()).toBe('20px');
  await expect(page.getByTestId('connection')).toHaveText(/here$/);

  // Back to normal takes the stamp off again.
  await device(page);
  await sizes.getByRole('button', { name: 'Normal', exact: true }).click();
  await expect(root).not.toHaveAttribute('data-text');
  expect(await rootSize()).toBe('16px');
});

test('a phone that asks for more contrast gets firmer lines and quiet words', async ({ page }) => {
  await comeIn(page, 'Cy Contrast');
  const tokens = () =>
    page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const get = (name: string) => css.getPropertyValue(name).trim();
      return { border: get('--border'), strong: get('--border-strong'), muted: get('--muted') };
    });
  const plain = await tokens();
  expect(plain.border).not.toBe(plain.strong);

  // In both themes, the explicit override included: the rule is made of the
  // tokens, so it follows whichever palette is in force.
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme, contrast: 'more' });
    const more = await tokens();
    expect(more.border).toBe(more.strong);
    expect(more.muted).not.toBe(plain.muted);
  }
  await device(page);
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  const forced = await tokens();
  expect(forced.border).toBe(forced.strong);
  await page.getByRole('button', { name: 'Follow the phone' }).click();
});

test('the app’s own words follow each dad, in the room they share', async ({ browser }) => {
  // The room writes no lines of its own any more, so there is no sentence in
  // the conversation left to translate. What is still two languages in one
  // room is everything the APP says — the night on home, the menu's rows, the
  // week — and it is per dad and per device rather than per group.
  const fr = await browser.newContext();
  const en = await browser.newContext();
  const marc = await fr.newPage();
  const sam = await en.newPage();

  await comeIn(marc, 'Marc');
  await comeIn(sam, 'Sam');

  await device(marc);
  await marc.getByRole('button', { name: 'FR', exact: true }).click();

  // Marc sets the night, in French, from home's card.
  await marc.getByRole('button', { name: 'Ferme', exact: true }).click();
  await marc.getByTestId('dad-night').click();
  await marc.getByTestId('night-standing').click();
  await marc.getByLabel('Jour', { exact: true }).selectOption('4');
  await marc.getByLabel('Heure', { exact: true }).fill('21:00');
  await marc.getByRole('button', { name: 'Enregistre' }).click();
  await marc.getByRole('button', { name: 'Ferme', exact: true }).click();

  // One night, two screens, two languages — and Sam was told without being
  // sent a sentence: the frame carried the night, and his own app says it in
  // his own words.
  await expect(marc.getByTestId('home-when')).toContainText('jeudi', { ignoreCase: true });
  await expect(sam.getByTestId('home-when')).toContainText('Thursday', { timeout: 15_000 });

  // And the conversation stayed the conversation: nothing about the night in
  // it, in either language. Not "no lines at all" — this room is shared with
  // the rest of the file, and a retry of it runs after tests that talk.
  await talk(marc);
  await expect(marc.getByTestId('line').filter({ hasText: /jeudi|thursday|21:00/i })).toHaveCount(
    0,
  );

  await fr.close();
  await en.close();
});

test('the day’s question is asked in the language it is read in', async ({ page }) => {
  await comeIn(page, 'Dave');

  await menu(page);
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: /^Questions/ })
    .click();
  const english = await page.getByTestId('prompt-body').textContent();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await device(page);
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByRole('button', { name: 'Ferme', exact: true }).click();
  await menu(page);
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: /^Les questions/ })
    .click();
  const french = await page.getByTestId('prompt-body').textContent();

  // The same question, and not the same words: one pool, one pick, two texts,
  // so a dad reading in French answers the question the others answered.
  expect(french).not.toBe(english);
  expect(french!.length).toBeGreaterThan(10);
});

test('a francophone can say so at the door, before he is anybody', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('The word')).toBeVisible();

  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByLabel('Ton nom')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entre' })).toBeVisible();

  // And the door remembers, so the room he walks into is already French.
  await page.getByLabel('Le mot').fill(E2E_PREFS_GROUP.code);
  await page.getByLabel('Ton nom').fill('Luc');
  await page.getByRole('button', { name: 'Entre' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/ici$/);
  await talk(page);
});

test('the phone’s own chrome follows the theme it was asked for', async ({ page }) => {
  await comeIn(page, 'Théo');

  const bar = () =>
    page.evaluate(
      () =>
        document.querySelector('meta[name="theme-color"]:not([media])')?.getAttribute('content') ??
        null,
    );

  // Nothing fixed while the phone decides: the media-query pair holds.
  expect(await bar()).toBeNull();

  await device(page);
  await page.getByRole('button', { name: 'Dark' }).click();
  expect(await bar()).toBe('#121314');

  await page.getByRole('button', { name: 'Light' }).click();
  expect(await bar()).toBe('#fcfcfb');

  await page.getByRole('button', { name: 'Follow the phone' }).click();
  expect(await bar()).toBeNull();
});

test('a dad changes the name he goes by, and the roster follows', async ({ browser }) => {
  const marc = await browser.newContext();
  const marcPage = await marc.newPage();
  await comeIn(marcPage, 'Gus');
  const sam = await browser.newContext();
  const samPage = await sam.newPage();
  await comeIn(samPage, 'Hank');

  await you(marcPage);
  await marcPage.getByTestId('my-name').fill('Gus-antoine');
  await marcPage.getByTestId('you').getByRole('button', { name: 'Save' }).click();

  // Who is who is the roster's job, and it changes without anybody
  // reconnecting. The room used to say it in a line as well; that was the
  // room talking about itself, one tap from the screen that answers it.
  await samPage.getByTestId('connection').click();
  await expect(samPage.getByTestId('roster-entry').filter({ hasText: 'Gus-antoine' })).toBeVisible({
    timeout: 15_000,
  });
  // Nothing said about it: not "no lines at all", which this shared room
  // cannot promise once the file has been retried, but no line naming him.
  await expect(samPage.getByTestId('line').filter({ hasText: /Gus/ })).toHaveCount(0);

  await marc.close();
  await sam.close();
});

test('a dad with no photo is his colour, his glasses and a smile', async ({ page }) => {
  await comeIn(page, 'Ivan Nash');
  await page.getByTestId('connection').click();
  // Never an empty grey circle, and no letters: the glasses sat across them.
  // A face with nothing written on it — the name is beside it.
  const entry = page.getByTestId('roster-entry').filter({ hasText: 'Ivan Nash' });
  await expect(entry.locator('.face-smile')).toHaveCount(1);
  await expect(entry.locator('.face-shades')).toHaveAttribute('data-glasses', 'shades');
  await expect(entry).not.toContainText('IN');
});

test('a photo he has just added wears his glasses, and a new pair lands on it', async ({
  page,
}) => {
  // Without closing Settings: the picture he just chose was a bare preview,
  // and the glasses only appeared on it after the sheet was reopened.
  await comeIn(page, 'Ugo Snap');
  await you(page);
  const face = page.getByTestId('you');

  await page.setInputFiles('#face', 'public/icon-192.png');
  await expect(face.locator('img')).toBeVisible();
  await expect(face.locator('.face-shades')).toHaveAttribute('data-glasses', 'shades');

  await page.getByTestId('glasses-open').click();
  await page.getByTestId('glasses-picker').getByTestId('glasses-round').click();
  await expect(face.locator('img')).toBeVisible();
  await expect(face.locator('.face-shades')).toHaveAttribute('data-glasses', 'round');
  // The button and the picture read the same list, so they agree.
  await expect(face.getByText('Change it')).toBeVisible();

  // Taking it off: the picture goes and stays gone. It used to come back for
  // a moment — the room's copy, until the room caught up — and the button
  // could say "Take it off" beside a face with no photo on it.
  await face.getByRole('button', { name: 'Take it off' }).click();
  await expect(face.locator('img')).toHaveCount(0);
  await expect(face.getByText('Add a face')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(200);
    await expect(face.locator('img')).toHaveCount(0);
  }
  await expect(face.locator('.face-shades')).toHaveAttribute('data-glasses', 'round');
});

test('he fits his glasses to his photo, and every face of his wears them there', async ({
  page,
}) => {
  await comeIn(page, 'Vic Fit');
  await you(page);

  // With no photo there is nothing to fit: a colour face is drawn to fit.
  await page.getByTestId('glasses-open').click();
  await expect(page.getByTestId('glasses-picker')).toBeVisible();
  await expect(page.getByTestId('glasses-fit')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.setInputFiles('#face', 'public/icon-192.png');
  const face = page.getByTestId('you');
  await expect(face.locator('img')).toBeVisible();

  await page.getByTestId('glasses-open').click();
  await page.getByTestId('glasses-fit').click();
  const fitter = page.getByTestId('glasses-fitter');
  await expect(fitter).toBeVisible();
  const area = fitter.getByTestId('fit-area');
  await expect(area).toHaveAttribute('data-fit', '0,0,1');

  // A drag moves them — down and to the right, by a share of the face.
  const box = (await area.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 14, box.y + box.height / 2 + 22, { steps: 5 });
  await page.mouse.up();
  const dragged = (await area.getAttribute('data-fit'))!.split(',').map(Number);
  expect(dragged[0]).toBeGreaterThan(0.05);
  expect(dragged[1]).toBeGreaterThan(0.1);

  // The keys move them too, and the slider sizes them.
  await area.focus();
  await page.keyboard.press('ArrowUp');
  const keyed = (await area.getAttribute('data-fit'))!.split(',').map(Number);
  expect(keyed[1]).toBeCloseTo(dragged[1]! - 0.01, 3);
  await fitter.getByTestId('fit-size').fill('1.3');
  await expect(area).toHaveAttribute('data-fit', /,1\.3$/);

  await fitter.getByTestId('fit-save').click();
  await expect(fitter).toHaveCount(0);

  // Not optimistic: his face in Settings wears them where he put them once
  // the room has it — and so does the face beside what he says.
  const worn = face.locator('.face-shades');
  await expect(worn).toHaveCSS('scale', '1.3');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await talk(page);
  await page.getByLabel('Say something').fill('fitted at last');
  await page.getByRole('button', { name: 'Send' }).click();
  const line = page.getByTestId('line').filter({ hasText: 'fitted at last' });
  await expect(line.locator('.face-shades')).toHaveCSS('scale', '1.3');
});

test('a dad chooses his glasses, and they stay his', async ({ page }) => {
  await comeIn(page, 'Ivo Frames');
  await you(page);

  // The app's shades until he chooses. One button beside his face opens the
  // six.
  await page.getByTestId('glasses-open').click();
  const picker = page.getByTestId('glasses-picker');
  await expect(picker.getByTestId('glasses-shades')).toHaveAttribute('aria-pressed', 'true');
  // Each of the six is him wearing it — his face, with that pair on — not
  // the pair on its own.
  for (const kind of ['shades', 'aviators', 'round', 'square', '3d', 'goggles']) {
    const option = picker.getByTestId(`glasses-${kind}`);
    await expect(option.locator('.face-smile')).toHaveCount(1);
    await expect(option.locator('.face-shades')).toHaveAttribute('data-glasses', kind);
  }

  // Not optimistic: the pair is his when the room has it, and every screen
  // hears it the same way — including this one.
  // His face has the shades on before he chooses anything: they are part of
  // every face, not a sign he is coming.
  const worn = page.getByTestId('you').locator('.face-shades');
  await expect(worn).toHaveAttribute('data-glasses', 'shades');

  await picker.getByTestId('glasses-aviators').click();
  // The picker closes once the room has the pair. Reopening before that
  // pressed the button of a popover that was still open — which closes it —
  // and the save then closed it too, leaving nothing to look in. CI found it.
  await expect(picker).toHaveCount(0);
  await page.getByTestId('glasses-open').click();
  await expect(picker.getByTestId('glasses-aviators')).toHaveAttribute('aria-pressed', 'true');
  // And the pair he chose is ON him — choosing that changed nothing on his
  // face read as choosing that did nothing.
  await expect(worn).toHaveAttribute('data-glasses', 'aviators');

  await page.reload();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  await you(page);
  await page.getByTestId('glasses-open').click();
  await expect(page.getByTestId('glasses-aviators')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  // Beside what he says, too.
  await talk(page);
  await page.getByLabel('Say something').fill('new frames tonight');
  await page.getByRole('button', { name: 'Send' }).click();
  const line = page.getByTestId('line').filter({ hasText: 'new frames tonight' });
  await expect(line.locator('.face-shades')).toHaveAttribute('data-glasses', 'aviators');
});

test('whoever won the last game wears gold, and the roster says so', async ({ page }) => {
  // The frame the table relays when a game ends, sent the way a framed dad's
  // browser sends it — over the room's socket — because a real jaffre cannot
  // be framed here. The bridge itself is jaffre's embed test and dads' parse.
  await comeIn(page, 'Zed Winner');
  await talk(page);
  await page.getByLabel('Say something').fill('good game all');
  await page.getByRole('button', { name: 'Send' }).click();
  const line = page.getByTestId('line').filter({ hasText: 'good game all' });
  await expect(line.locator('.face-shades')).not.toHaveClass(/face-champion/);

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws`);
        ws.onmessage = (e) => {
          if (typeof e.data === 'string' && e.data.includes('"t":"hello"')) {
            ws.send(
              JSON.stringify({
                t: 'table',
                event: { v: 1, t: 'game-over', summary: '41–37, Sun win', winners: ['Zed Winner'] },
              }),
            );
            setTimeout(() => {
              ws.close();
              resolve();
            }, 300);
          }
        };
      }),
  );

  // Gold, on every face of his: beside what he said, and in the header.
  await expect(line.locator('.face-shades')).toHaveClass(/face-champion/);
  // A screen reader cannot see a gold pair; the roster tells it.
  await page.getByTestId('connection').click();
  await expect(page.getByTestId('roster-entry').filter({ hasText: 'Zed Winner' })).toContainText(
    'who won the last game',
  );
});

test('he picks his colour, is told what it changes, and can go back to automatic', async ({
  page,
}) => {
  await comeIn(page, 'Colourful');
  await you(page);

  // Its own control beside his name, and it says what it changes.
  await page.getByTestId('colour-open').click();
  await expect(page.getByTestId('colour-what')).toContainText('your name');
  await expect(page.getByTestId('colour-what')).toContainText('quote');
  await expect(page.getByTestId('colour-picker').getByRole('button')).toHaveCount(12);

  // One of the new ones, and it is on the face at once.
  await page.getByTestId('colour-11').click();
  await expect(page.getByTestId('colour-11')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('you').locator('.face-blank, .face').first()).toHaveCSS(
    '--dad',
    // --dad-11 in the light palette, or in the dark one.
    /#7a4e2d|#d9b08c/i,
  );

  // And it is his on a reload: it lives in the room, not the tab.
  await page.reload();
  await you(page);
  await page.getByTestId('colour-open').click();
  await expect(page.getByTestId('colour-11')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('colour-auto').click();
  await expect(page.getByTestId('colour-auto')).toHaveCount(0);
  await expect(page.getByTestId('colour-11')).toHaveAttribute('aria-pressed', 'false');
});

/**
 * A second device for the dad on `first`, let in by a code typed on the
 * first: a fresh context that ends up as the SAME member, not a new dad.
 * `first` is left in Settings, where the code was typed. `waiting` runs while
 * the new device shows its code, before anybody has typed it.
 */
let paired = 0;
async function pairedDevice(
  browser: Browser,
  first: Page,
  waiting?: (second: Page) => Promise<void>,
): Promise<Page> {
  // The home-screen app: nothing stored, so it is a stranger at the door.
  // From an address of its own: every pairing ASK counts against the join
  // bucket of the address it came from, and the suite's one shared bucket
  // (`local`, ten in ten minutes) ran dry on CI once a third test asked —
  // every join in every file after it was 429 (2026-11-02).
  const second = await (
    await browser.newContext({ extraHTTPHeaders: { 'CF-Connecting-IP': `10.9.8.${++paired}` } })
  ).newPage();
  await second.goto('/');
  await second.getByTestId('pair-start').click();
  await expect(second.getByTestId('pair-code')).toHaveText(/^[A-Z2-9]{8}$/);
  const code = (await second.getByTestId('pair-code').textContent()) ?? '';
  await waiting?.(second);

  // From Settings, beside the other things about a phone.
  await device(first);
  await first.getByTestId('settings-link').click();
  await first.getByTestId('pair-code-in').fill(code.toLowerCase());
  await first.getByRole('button', { name: 'Let it in' }).click();
  await expect(first.getByTestId('pair-done')).toBeVisible();

  await expect(second.getByTestId('connection')).toHaveText(/here$/, { timeout: 15_000 });
  return second;
}

test('a new device asks with a code and comes in as the same dad', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  await comeIn(first, 'Pia Phone');
  const second = await pairedDevice(browser, first);

  // And the second device is in, as him: his name, not a new dad's.
  await you(second);
  await expect(second.getByTestId('my-name')).toHaveValue('Pia Phone');

  await first.context().close();
  await second.context().close();
});

test('a code that did not go through says why, and stays to be sent again', async ({ page }) => {
  await comeIn(page, 'Percy Pairs');
  await device(page);
  await page.getByTestId('settings-link').click();
  const field = page.getByTestId('pair-code-in');
  const alert = page.getByTestId('pair-approve').getByRole('alert');
  const letIn = page.getByRole('button', { name: 'Let it in' });
  await field.fill('ABCD2345');

  // Every answer is made up here: a real wrong code spends a try from the
  // bucket the whole suite shares.
  const path = /\/api\/pair\/approve$/;
  await page.route(path, (route) => route.abort());
  await letIn.click();
  await expect(alert).toHaveText('That didn’t go through. Try again.');
  await expect(field).toHaveValue('ABCD2345');

  // The same button is the retry, with the code still there.
  await page.unroute(path);
  await page.route(path, (route) =>
    route.fulfill({ status: 429, json: { error: 'too_many_attempts', retryAfterSeconds: 200 } }),
  );
  await letIn.click();
  await expect(alert).toHaveText('Too many tries. Give it 4 minutes.');
  await expect(field).toHaveValue('ABCD2345');

  await page.unroute(path);
  await page.route(path, (route) => route.fulfill({ status: 500 }));
  await letIn.click();
  await expect(alert).toHaveText('That didn’t go through. Try again.');

  // And a code nobody is asking with is still told so.
  await page.unroute(path);
  await page.route(path, (route) => route.fulfill({ status: 404, json: { error: 'bad_code' } }));
  await letIn.click();
  await expect(alert).toHaveText('No device is asking with that code.');
  await expect(field).toHaveValue('ABCD2345');
  await expect(letIn).toBeEnabled();
});

test('a device that was let in comes in even when its first look at the room fails', async ({
  browser,
}) => {
  const first = await (await browser.newContext()).newPage();
  await comeIn(first, 'Ina Inside');
  let looks = 0;
  const polls: number[] = [];
  const second = await pairedDevice(browser, first, async (page) => {
    page.on('response', (res) => {
      if (res.url().endsWith('/api/pair/poll')) polls.push(res.status());
    });
    // Nothing asks who he is while the code is up, so the next ask is the one
    // right after the yes.
    await page.route(/\/api\/me$/, (route) => (looks++ === 0 ? route.abort() : route.continue()));
  });
  expect(looks).toBeGreaterThan(1);
  // The spent code is never asked about again: that answer is a 404, which is
  // what put "ran out" in front of a man who was in.
  expect(polls.filter((status) => status !== 202)).toEqual([200]);

  await first.context().close();
  await second.context().close();
});

test('one bad answer while the code is up does not end it', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  await comeIn(first, 'Wade Waits');
  const second = await pairedDevice(browser, first, async (page) => {
    let polls = 0;
    await page.route(/\/api\/pair\/poll$/, (route) =>
      polls++ === 0 ? route.fulfill({ status: 500 }) : route.continue(),
    );
    // It asked again after the 500, and the code is still up: the sentence that
    // it ran out takes the code's place.
    await expect.poll(() => polls, { timeout: 10_000 }).toBeGreaterThan(1);
    await expect(page.getByTestId('pair-code')).toBeVisible();
  });

  await first.context().close();
  await second.context().close();
});

/**
 * The room's switches follow the room while Settings is open (2026-11-02).
 * They were a copy taken when the sheet opened, so the creator flipping one
 * on his laptop left his phone's open Settings saying the old thing.
 */
test('a switch flipped on his other device shows on the Settings already open', async ({
  browser,
}) => {
  // A room with a creator, so the switches are somebody's: his own, opened
  // from an address of its own (three rooms a day per address).
  const laptop = await (
    await browser.newContext({ extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.7.1' } })
  ).newPage();
  await laptop.goto('/');
  await laptop.getByTestId('start-room').click();
  await laptop.getByLabel('What to call it').fill('The Switch Room');
  await laptop.getByLabel('The word to get in').fill(`switch room ${Date.now().toString(36)}`);
  await laptop.getByLabel('Your name').fill('Sid Switch');
  await laptop.getByTestId('open-room').click();
  await expect(laptop.getByTestId('connection')).toHaveText(/here$/, { timeout: 20_000 });
  const phone = await pairedDevice(browser, laptop);
  await laptop.reload();

  // The phone stands on the list, the laptop in the room's leaf.
  await settings(phone);
  const summary = phone.getByTestId('settings-room-summary');
  await expect(summary).toHaveText('Questions · The week · The table');
  await thisRoom(laptop);
  await laptop.getByTestId('room-week').click();
  await expect(laptop.getByTestId('room-week')).toHaveAttribute('aria-checked', 'false');
  await expect(summary).toHaveText('Questions · The table');

  // And the phone in the leaf itself, while the laptop turns the table off.
  await phone.getByTestId('settings-room').click();
  await expect(phone.getByTestId('room-week')).toHaveAttribute('aria-checked', 'false');
  await laptop.getByTestId('room-table').click();
  await expect(phone.getByTestId('room-table')).toHaveAttribute('aria-checked', 'false');

  // His own flip on the phone still answers the finger, and the laptop's
  // open leaf follows it the same way.
  await phone.getByTestId('room-week').click();
  await expect(phone.getByTestId('room-week')).toHaveAttribute('aria-checked', 'true');
  await expect(laptop.getByTestId('room-week')).toHaveAttribute('aria-checked', 'true');
  await expect(phone.getByTestId('room-table')).toHaveAttribute('aria-checked', 'false');

  await laptop.context().close();
  await phone.context().close();
});

test('a switch that did not save goes back and says so', async ({ browser }) => {
  // The creator, in a room of his own from an address of its own.
  const page = await (
    await browser.newContext({ extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.7.5' } })
  ).newPage();
  await page.goto('/');
  await page.getByTestId('start-room').click();
  await page.getByLabel('What to call it').fill('The Stuck Switch');
  await page.getByLabel('The word to get in').fill(`stuck switch ${Date.now().toString(36)}`);
  await page.getByLabel('Your name').fill('Stu Stuck');
  await page.getByTestId('open-room').click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/, { timeout: 20_000 });

  await thisRoom(page);
  const week = page.getByTestId('room-week');
  const alert = page.getByTestId('settings-leaf-room').getByRole('alert');
  await expect(week).toHaveAttribute('aria-checked', 'true');
  await expect(alert).toHaveCount(0);

  // The switches' own path and nothing under it (/mine, /leave).
  const path = /\/api\/rooms$/;
  await page.route(path, (route) => route.fulfill({ status: 500 }));
  await week.click();
  await expect(alert).toHaveText('That didn’t save. Try again.');
  await expect(week).toHaveAttribute('aria-checked', 'true');

  // The next press goes through: the line goes, and the room has it.
  await page.unroute(path);
  await week.click();
  await expect(alert).toHaveCount(0);
  await expect(week).toBeEnabled();
  await expect(week).toHaveAttribute('aria-checked', 'false');
  await expect(alert).toHaveCount(0);
  await page.reload();
  await thisRoom(page);
  await expect(week).toHaveAttribute('aria-checked', 'false');

  await page.context().close();
});

test('a sign out that did not go through says so and leaves him in', async ({ page }) => {
  await comeIn(page, 'Otis Out');
  await settings(page);
  const out = page.getByTestId('settings-sign-out');
  const alert = page.getByTestId('settings').getByRole('alert');
  const door = page.getByLabel('The word');
  await expect(alert).toHaveCount(0);

  let reports = 0;
  let asked = 0;
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname === '/api/oops') reports += 1;
    if (pathname === '/api/leave') asked += 1;
  });

  // The connection drops, slowly enough to see that a second press cannot
  // send a second request.
  const path = /\/api\/leave$/;
  let drop = () => {};
  const dropped = new Promise<void>((resolve) => (drop = resolve));
  await page.route(path, async (route) => {
    await dropped;
    await route.abort();
  });
  await out.click();
  await expect(out).toBeDisabled();
  drop();
  await expect(alert).toHaveText('That didn’t work. Try again.');
  await expect(out).toBeEnabled();
  await expect(page.locator('main.room')).toBeVisible();
  await expect(door).toHaveCount(0);
  expect(asked).toBe(1);

  // The server falls over: the cookie was not cleared, so he is not out.
  await page.unroute(path);
  await page.route(path, (route) => route.fulfill({ status: 500 }));
  await out.click();
  await expect.poll(() => asked).toBe(2);
  await expect(out).toBeEnabled();
  await expect(alert).toHaveText('That didn’t work. Try again.');
  await expect(page.locator('main.room')).toBeVisible();
  await expect(door).toHaveCount(0);

  // And one that goes through is the door.
  await page.unroute(path);
  await out.click();
  await expect(door).toBeVisible();
  await expect(page.locator('main.room')).toHaveCount(0);
  expect(reports).toBe(0);
});

/**
 * One seen mark per dad, not per phone (Marc asked, 2026-11-02): reading on
 * one of his devices clears the count on the other, live, and the mark is
 * still his after a reload because the room hands it back in its hello.
 */
test('reading on one of his phones clears the count on the other', async ({ browser }) => {
  const phone = await (await browser.newContext()).newPage();
  await comeIn(phone, 'Seen Twice');
  const laptop = await pairedDevice(browser, phone);
  // The phone back on home, where it is not reading anything.
  await phone.reload();
  await home(phone);

  // The sentinel: another dad, also standing on home. His mark is his own.
  const other = await (await browser.newContext()).newPage();
  await comeIn(other, 'Seen Elsewhere');
  await home(other);

  const poster = await (await browser.newContext()).newPage();
  await comeIn(poster, 'Seen Poster');
  for (const n of ['01', '02', '03']) {
    await poster.getByLabel('Say something').fill(`read on the laptop ${n}`);
    await poster.getByRole('button', { name: 'Send' }).click();
    await expect(poster.getByTestId('line').filter({ hasText: `laptop ${n}` })).toBeVisible();
  }
  await expect(phone.getByTestId('home-new')).toContainText('3 new');
  await expect(phone).toHaveTitle(/^\(3\) /);
  await expect(other.getByTestId('home-new')).toContainText('3 new');

  // He reads them on the laptop, down to the newest.
  await talk(laptop);
  await expect(laptop.getByTestId('line').filter({ hasText: 'laptop 03' })).toBeInViewport();

  // The phone's count goes, without a reload: the room told it.
  await expect(phone.getByTestId('home-new')).toHaveCount(0);
  await expect(phone).not.toHaveTitle(/^\(/);
  // And nobody else's moved.
  await expect(other.getByTestId('home-new')).toContainText('3 new');

  // A reload with this phone's own copy wound back to the start: only the
  // room's mark, in its hello, can say he has read them.
  await phone.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('dads.seen.')) localStorage.setItem(key, '1');
    }
  });
  await phone.reload();
  await home(phone);
  await expect(phone.getByTestId('connection')).toHaveText(/here$/);
  await expect(phone.getByTestId('line').filter({ hasText: 'laptop 03' })).toHaveCount(1);
  await expect(phone.getByTestId('home-new')).toHaveCount(0);
  await expect(phone).not.toHaveTitle(/^\(/);

  for (const page of [phone, laptop, other, poster]) await page.context().close();
});

test('the home-screen app leads with the way in as himself', async ({ browser }) => {
  // A phone that has added the app: Safari's own flag, which is the one that
  // is true on an iPhone.
  const app = await (await browser.newContext()).newPage();
  await app.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
  await app.goto('/');
  const nudge = app.getByTestId('pair-nudge');
  await expect(nudge).toBeVisible();
  // The one button, and it asks for a code rather than making a second dad.
  await expect(app.getByTestId('pair-start')).toHaveCount(1);
  await nudge.getByTestId('pair-start').click();
  await expect(app.getByTestId('pair-code')).toHaveText(/^[A-Z2-9]{8}$/);

  // In a browser tab nothing leads: the form is the door, the button is quiet.
  const tab = await (await browser.newContext()).newPage();
  await tab.goto('/');
  await expect(tab.getByTestId('pair-nudge')).toHaveCount(0);
  await expect(tab.getByTestId('pair-start')).toHaveCount(1);

  await app.context().close();
  await tab.context().close();
});

/**
 * Quiet hours and a pause (2026-10-29).
 *
 * The reminder switch only exists where a browser can subscribe to push,
 * which headless Chromium cannot do against a real push service, so the page
 * is told it already has a subscription and the server is told it knows it.
 * What is proved is the screen and the route behind it; whether a phone
 * really stays quiet is `test/quiet-route.test.ts`, on the real rows.
 */
async function withReminderOn(page: Page) {
  await page.addInitScript(() => {
    // Headless Chromium reports notifications as denied, which the app rightly
    // reads as "blocked" and offers nothing; granting it by the context does not
    // change what the page reads.
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    PushManager.prototype.getSubscription = async () =>
      ({ endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-quiet' }) as PushSubscription;
  });
  await page.route('**/api/push?*', (route) =>
    route.fulfill({ json: { key: 'e2e', known: true } }),
  );
}

test('a dad pauses his notifications, sets quiet hours, and both are still there after a reload', async ({
  page,
}) => {
  await withReminderOn(page);
  await comeIn(page, 'Quiet Marc');
  await device(page);

  // Offered only once the reminder is on, and folded: its label says what is
  // in force, so he need not open it to know.
  const fold = page.getByTestId('quiet-open');
  await expect(fold).toHaveText('Quiet hours and pause');
  await fold.click();

  // A pause: one tap, and the label and the sheet both say until when.
  await page.getByTestId('quiet-pause-8h').click();
  await expect(page.getByTestId('quiet-paused')).toContainText('Paused until');
  await expect(fold).toContainText('Paused until');
  await expect(page.getByTestId('quiet-pause-1h')).toHaveCount(0);

  // It survives a reload: it is the server's, not the page's.
  await page.reload();
  await device(page);
  await expect(page.getByTestId('quiet-open')).toContainText('Paused until');

  // Resume, and the three pauses are back.
  await page.getByTestId('quiet-open').click();
  await page.getByTestId('quiet-resume').click();
  await expect(page.getByTestId('quiet-pause-1h')).toBeVisible();
  await expect(page.getByTestId('quiet-open')).toHaveText('Quiet hours and pause');

  // Quiet hours: a night's sleep to start from, then his own times.
  await page.getByTestId('quiet-window').click();
  await expect(page.getByTestId('quiet-from')).toHaveValue('22:00');
  await expect(page.getByTestId('quiet-to')).toHaveValue('07:00');
  await page.getByTestId('quiet-from').fill('23:30');
  await expect(page.getByTestId('quiet-open')).toContainText('Quiet 23:30–07:00');

  // The server holds what the screen shows, in his own zone.
  const saved = await page.evaluate(() => fetch('/api/quiet').then((r) => r.json()));
  expect(saved).toMatchObject({ from: '23:30', to: '07:00' });
  expect(typeof saved.tz).toBe('string');

  // And turning it off clears it.
  await page.getByTestId('quiet-window').click();
  await expect(page.getByTestId('quiet-from')).toHaveCount(0);
  await expect(page.getByTestId('quiet-open')).toHaveText('Quiet hours and pause');
});

/** His quiet hours, switched on and open, and every window the page sends. */
async function quietHours(page: Page, name: string) {
  await withReminderOn(page);
  await comeIn(page, name);
  await device(page);
  await page.getByTestId('quiet-open').click();
  await page.getByTestId('quiet-window').click();
  await expect(page.getByTestId('quiet-from')).toHaveValue('22:00');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'PUT' || !request.url().endsWith('/api/quiet')) return;
    const { window } = request.postDataJSON() as { window: { from: string; to: string } | null };
    sent.push(window ? `${window.from}-${window.to}` : 'off');
  });
  return sent;
}

/** Holds every save of the quiet hours until it is let go. */
async function holdSaves(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/quiet', async (route) => {
    if (route.request().method() === 'PUT') await held;
    await route.continue();
  });
  return release;
}

test('a quiet hour is typed whole before it is saved, and the field keeps the keyboard', async ({
  page,
}) => {
  // 2026-12-30: the first digit was saved as a time, and the save disabled the
  // field under the second. Whether the field is on a 12 or a 24-hour clock is
  // the browser's own language, which a context's `locale` does not change, so
  // the digits are a whole time on both: 11:30, or 11:30 PM over 22:00.
  const sent = await quietHours(page, 'Quiet Typist');
  const release = await holdSaves(page);

  const from = page.getByTestId('quiet-from');
  await from.focus();
  await page.keyboard.type('1130');
  await expect(from).toHaveValue(/^(11|23):30$/);
  const typed = await from.inputValue();
  // Saved without his leaving the field, and while the answer is out it is
  // still his to type in; the label says only what the server holds.
  await expect.poll(() => sent).toEqual([`${typed}-07:00`]);
  await expect(from).toBeFocused();
  await expect(from).toBeEnabled();
  await expect(page.getByTestId('quiet-open')).toHaveText('Quiet 22:00–07:00');

  release();
  await expect(page.getByTestId('quiet-open')).toHaveText(`Quiet ${typed}–07:00`);
  await expect(from).toBeFocused();
  // Leaving it now sends nothing more: the next save is the other end's.
  await page.getByTestId('quiet-to').fill('08:00');
  await expect(page.getByTestId('quiet-open')).toHaveText(`Quiet ${typed}–08:00`);
  expect(sent).toEqual([`${typed}-07:00`, `${typed}-08:00`]);
});

test('a quiet hour that did not save stays in the field, and leaving it again retries', async ({
  page,
}) => {
  const sent = await quietHours(page, 'Quiet Retry');
  let good = false;
  await page.route('**/api/quiet', (route) =>
    good || route.request().method() !== 'PUT' ? route.continue() : route.fulfill({ status: 500 }),
  );
  const from = page.getByTestId('quiet-from');
  const alert = page.getByTestId('quiet').getByRole('alert');

  await from.fill('23:30');
  await from.blur();
  await expect(alert).toHaveText('Couldn’t save that. Try again.');
  await expect(from).toHaveValue('23:30');
  await expect(page.getByTestId('quiet-open')).toHaveText('Quiet 22:00–07:00');

  good = true;
  await from.focus();
  await from.blur();
  await expect(page.getByTestId('quiet-open')).toHaveText('Quiet 23:30–07:00');
  await expect(alert).toHaveCount(0);
  await expect(from).toHaveValue('23:30');
  expect(sent).toEqual(['23:30-07:00', '23:30-07:00']);
});

test('a quiet hour is kept when the fold closes on it, and never outlives the switch', async ({
  page,
}) => {
  const sent = await quietHours(page, 'Quiet Closer');
  const fold = page.getByTestId('quiet-open');
  const from = page.getByTestId('quiet-from');

  // Emptied and left: the saved time comes back.
  await from.fill('');
  await from.blur();
  await expect(from).toHaveValue('22:00');

  // The fold closed from under the field, with no blur of its own first.
  await from.fill('23:30');
  await fold.evaluate((button: HTMLElement) => button.click());
  await expect(fold).toHaveText('Quiet 23:30–07:00');
  await fold.click();

  // Switched off while a time is on its way: the switch has the last word.
  const release = await holdSaves(page);
  await from.fill('21:15');
  await page.getByTestId('quiet-window').click();
  release();
  await expect(from).toHaveCount(0);
  await expect(fold).toHaveText('Quiet hours and pause');
  expect(sent).toEqual(['23:30-07:00', '21:15-07:00', 'off']);
  const saved = await page.evaluate(() => fetch('/api/quiet').then((r) => r.json()));
  expect(saved).toMatchObject({ from: null, to: null });
});

test('quiet hours are not offered until the reminder is on, and read in French', async ({
  page,
  browser,
}) => {
  await comeIn(page, 'Quiet Off');
  await device(page);
  await expect(page.getByTestId('quiet-open')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  // A dad of his own: a page in this context would already be Quiet Off.
  const fr = await (await browser.newContext()).newPage();
  await withReminderOn(fr);
  await comeIn(fr, 'Quiet Fr');
  await fr.evaluate(() => localStorage.setItem('dads.lang', 'fr'));
  await fr.reload();
  await device(fr);
  await expect(fr.getByTestId('quiet-open')).toHaveText('Heures calmes et pause');
});

test('the device row says what was chosen, and coming back to the list asks nothing', async ({
  page,
}) => {
  // 2026-11-02: the list used to ask the service worker and the server about
  // the reminder every time it showed, a return from any leaf included, and
  // read the theme and the text size off <html> while it rendered.
  await withReminderOn(page);
  let asked = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/push') asked += 1;
  });
  await comeIn(page, 'Rory Remind');
  await settings(page);
  const summary = page.getByTestId('settings-device-summary');
  await expect(summary).toHaveText('EN · Reminders on');
  expect(asked).toBe(1);

  // The leaf's switch asks once for itself; a choice there is on the list
  // when he comes back, and the return asks nothing.
  await page.getByTestId('settings-device').click();
  await expect(page.getByTestId('remind')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.getByTestId('leaf-back').click();
  await expect(summary).toHaveText('EN · Dark · Reminders on');
  await page.getByTestId('settings-you').click();
  await page.getByTestId('leaf-back').click();
  await expect(page.getByTestId('settings-you')).toBeFocused();
  // The sentinel: the device leaf again is exactly one more ask, so the two
  // returns before it made none.
  await page.getByTestId('settings-device').click();
  await expect(page.getByTestId('remind')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => asked).toBe(3);
  await page.getByRole('button', { name: 'Follow the phone', exact: true }).click();
  await page.getByTestId('leaf-back').click();
  await expect(summary).toHaveText('EN · Reminders on');
  expect(asked).toBe(3);
});

test('a reminder switch that did not save says so and stays off', async ({ page }) => {
  let good = false;
  await canBeReminded(page, () => good);
  await comeIn(page, 'Una Unsaved');
  await device(page);
  const remind = page.getByTestId('remind');
  const alert = page.getByTestId('settings-leaf-device').getByRole('alert');
  await expect(remind).toHaveAttribute('aria-checked', 'false');

  await remind.click();
  await expect(alert).toHaveText('That didn’t save. Try again.');
  await expect(remind).toHaveAttribute('aria-checked', 'false');

  // No to the browser's own question is his choice: the line from the press
  // before goes, and nothing takes its place.
  await page.evaluate(() => localStorage.setItem('e2e.permission', 'denied'));
  await remind.click();
  await expect(alert).toHaveCount(0);
  await expect(remind).toBeEnabled();
  await expect(alert).toHaveCount(0);
  await expect(remind).toHaveAttribute('aria-checked', 'false');

  // And one that saves is simply on.
  await page.evaluate(() => localStorage.removeItem('e2e.permission'));
  good = true;
  await remind.click();
  await expect(remind).toHaveAttribute('aria-checked', 'true');
  await expect(alert).toHaveCount(0);
});

test('his own face wears the fit even when the room answers before the upload does', async ({
  page,
}) => {
  // The room's `member` frame often beats the upload's own response by a few
  // milliseconds; held back here so it always does. The picture he just chose
  // used to be kept as a preview after the room had caught up, and a preview
  // is drawn WITHOUT his fit, so his face in Settings never wore it.
  await page.route('**/api/me/face', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    const response = await route.fetch();
    await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({ response });
  });
  await comeIn(page, 'Vic Late');
  await you(page);
  await page.setInputFiles('#face', 'public/icon-192.png');
  const face = page.getByTestId('you');
  await expect(face.locator('img')).toBeVisible();
  // Let the delayed response land: `busy` is off once the upload has settled.
  await expect(page.getByTestId('glasses-open')).toBeEnabled();
  await page.waitForTimeout(1200);

  await page.getByTestId('glasses-open').click();
  await page.getByTestId('glasses-fit').click();
  const fitter = page.getByTestId('glasses-fitter');
  await fitter.getByTestId('fit-size').fill('1.3');
  await fitter.getByTestId('fit-save').click();
  await expect(fitter).toHaveCount(0);

  await expect(face.locator('.face-shades')).toHaveCSS('scale', '1.3');
});
