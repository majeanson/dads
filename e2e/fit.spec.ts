import { expect, test, type Browser, type Page } from '@playwright/test';
import { E2E_FIT_GROUP } from './global-setup';
import { canBeReminded, home, menu, talk } from './talk';

// One group, one night: the last test here clears it to reach the calendar,
// and every other test in the file sets one.
test.describe.configure({ mode: 'serial' });

/**
 * Home never scrolls, and neither does a sheet that can help it.
 *
 * Every size on home is a clamp on the screen's height, set against a
 * measured budget with about ten pixels to spare on the smallest phone. That
 * is a number a future change to one padding will quietly eat, and nothing
 * else in the suite would notice: a screen that scrolls by twelve pixels
 * passes every behavioural test there is. So this one measures.
 *
 * The small phone is the iPhone SE from the home screen, which is the tight
 * case; the laptop is where home goes two-column and the sheets are panels.
 */
const SMALL = { width: 390, height: 667 };
/** The narrowest phone anybody still carries. 390 is the design target, but
 * a row that fits 390 and not 360 is a row half of Android cannot read. */
const NARROW = { width: 360, height: 740 };
const LAPTOP = { width: 1280, height: 800 };
/** A browser window on a laptop, not maximised: where the two columns first
 * ran past the page edge, because a bare 1fr cannot shrink below its rows. */
const WINDOW = { width: 940, height: 540 };
/**
 * Measured at rest. A table that fills swells the card (`dads-cheer`, 900ms,
 * up to `scale(1.025)`) on every phone that has not seen it yet, so a fresh
 * context lands home mid-swell, 3–5px wider than its column, and a measure
 * taken on a fixed wait catches it at the peak. That only happens when the
 * group has a full table for the night `comeIn` sets: on a Saturday, the
 * full-table test's "five days out" IS Thursday. Reduced motion is how the
 * app itself stands still (1ms animations), so this measures the layout and
 * not a moment of the motion.
 */
const STILL = { reducedMotion: 'reduce' } as const;

async function comeIn(page: Page, name: string) {
  await page.goto('/');
  await page.getByLabel('The word').fill(E2E_FIT_GROUP.code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.getByTestId('connection')).toHaveText(/here$/);
  // With a night on the card, which is its tallest shape.
  await page.evaluate(() =>
    fetch('/api/night', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ night: { weekday: 4, time: '21:00', tz: 'America/Montreal' } }),
    }),
  );
  await expect(page.getByTestId('home-when')).toBeVisible();
}

/** Pixels of content past the bottom of the box: nought is the only pass. */
function overflow(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) throw new Error(`${sel}: not on the page`);
    return Math.max(0, el.scrollHeight - el.clientHeight);
  }, selector);
}

/**
 * Anything hanging off either edge of the SCREEN, named and measured.
 *
 * `scrollWidth` is no use for this on its own: `overflow-x: clip` on the room
 * makes a box's own scrollWidth equal its clientWidth however far its contents
 * reach, so a card twelve pixels wider than the phone reports itself content.
 * This asks the viewport instead, which cannot be told not to look.
 */
function past(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) throw new Error(`${sel}: not on the page`);
    const box = el.getBoundingClientRect();
    const out: string[] = [];
    if (box.right > window.innerWidth + 1) {
      out.push(`${sel}: ${Math.round(box.right - window.innerWidth)}px past the right`);
    }
    if (box.left < -1) out.push(`${sel}: ${Math.round(-box.left)}px past the left`);
    return out;
  }, selector);
}

/** And past the right-hand edge of its own box. */
function sideways(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) throw new Error(`${sel}: not on the page`);
    return Math.max(0, el.scrollWidth - el.clientWidth);
  }, selector);
}

for (const [label, viewport] of [
  ['the small phone', SMALL],
  ['a laptop', LAPTOP],
  ['a laptop window', WINDOW],
] as const) {
  test(`home fits ${label} without scrolling`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, ...STILL });
    const page = await context.newPage();
    await comeIn(page, `Fit ${label}`);
    // Let the fonts and the night land before measuring.
    await page.waitForTimeout(300);
    expect(await overflow(page, '.home')).toBe(0);
    expect(await sideways(page, '.home')).toBe(0);
    expect(await sideways(page, 'main.room')).toBe(0);
    await context.close();
  });
}

test('every sheet fits the small phone without scrolling', async ({ browser }) => {
  const context = await browser.newContext({ viewport: SMALL });
  const page = await context.newPage();
  await comeIn(page, 'Fit sheets');
  const rooms = page.getByRole('navigation', { name: 'Rooms' });
  const close = () => page.getByRole('button', { name: 'Close', exact: true }).first().click();
  // The sheet's scrolling area is the content under its header.
  const content = '[role="dialog"] > div:last-child';

  const scenes: [string, () => Promise<void>][] = [
    [
      'the questions',
      async () => {
        await menu(page);
        await rooms.getByRole('button', { name: /^Questions/ }).click();
      },
    ],
    [
      'the week',
      async () => {
        await menu(page);
        await rooms.getByRole('button', { name: /^The week/ }).click();
      },
    ],
    [
      'settings',
      async () => {
        await home(page);
        await page.getByTestId('home-settings').click();
      },
    ],
    // Each leaf of Settings (2026-11-02) fits too, at the normal size.
    ...(
      [
        ['settings, you', 'settings-you'],
        ['settings, this room', 'settings-room'],
        ['settings, this device', 'settings-device'],
      ] as const
    ).map(
      ([scene, row]) =>
        [
          scene,
          async () => {
            await home(page);
            await page.getByTestId('home-settings').click();
            await page.getByTestId(row).click();
          },
        ] as [string, () => Promise<void>],
    ),
    [
      'the invite',
      async () => {
        await home(page);
        await page.getByTestId('home-settings').click();
        await page.getByTestId('settings-invite').click();
      },
    ],
    [
      'dad night',
      async () => {
        await home(page);
        await page.getByTestId('dad-night').click();
      },
    ],
  ];
  const over: string[] = [];
  for (const [scene, open] of scenes) {
    await open();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(300);
    const px = await overflow(page, content);
    if (px > 0) {
      // Say what was on the sheet, so a failure that will not reproduce (one
      // question in a hundred is the day's, and CI draws it at random) is
      // explained by its own message: the blocks, tallest last, and the text.
      const what = await page.evaluate((sel) => {
        const el = document.querySelector(sel) as HTMLElement;
        const blocks = [...el.querySelectorAll('section, p, h2, h3, ul, button')]
          .map((b) => ({
            tag: b.tagName.toLowerCase(),
            id: b.getAttribute('data-testid') ?? '',
            h: Math.round(b.getBoundingClientRect().height),
            text: (b.textContent ?? '').trim().slice(0, 70),
          }))
          .filter((b) => b.h > 0);
        return JSON.stringify({ client: el.clientHeight, scroll: el.scrollHeight, blocks });
      }, content);
      over.push(`${scene}: ${px}px past the bottom ${what}`);
    }
    await close();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  expect(over).toEqual([]);
  await context.close();
});

/** A dad in the fit group, on the narrowest phone, reading in French. */
async function narrow(browser: Browser, name: string) {
  const context = await browser.newContext({ viewport: NARROW });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByLabel('Le mot').fill(E2E_FIT_GROUP.code);
  await page.getByLabel('Ton nom').fill(name);
  await page.getByRole('button', { name: 'Entre' }).click();
  await expect(page.getByTestId('connection')).toBeVisible();
  return { context, page };
}

test('the menu fits a narrow phone in French, with both marks on it', async ({ browser }) => {
  // A dad who has just arrived has a question he has not answered and a week
  // he has not filled in, so both rows carry their mark — and a mark is the
  // longest a row ever gets. In French, on a 360px phone, that row made the
  // whole nav wider than the sheet it sits in: a menu row never wraps, and
  // an implicit grid column takes the width of its widest child.
  const { context, page } = await narrow(browser, 'Fit Menu');
  await page.getByTestId('home-go').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  const nav = page.getByRole('navigation', { name: 'Rooms' });
  await expect(nav).toBeVisible();
  // The marks really are on it: without them this proves nothing.
  await expect(page.getByTestId('mark-prompts')).toBeVisible();
  await expect(page.getByTestId('mark-board')).toBeVisible();
  await page.waitForTimeout(200);

  expect(await sideways(page, '.menu')).toBe(0);
  expect(await sideways(page, '[role="dialog"] > div:last-child')).toBe(0);
  expect(await sideways(page, 'html')).toBe(0);

  await context.close();
});

test('the questions fit a narrow phone in French, history and all', async ({ browser }) => {
  // The row that says what was asked before carries the COUNT of it, and in
  // French it is the longest row in the app: "Ce qui a été demandé avant" and
  // a number beside it. A button never wraps, so a row too long for the
  // screen does not wrap either — it makes its grid wider than the sheet, and
  // takes the form above it off the right-hand edge with it. A group that has
  // never been asked anything has no count and never shows this, which is why
  // the fixture has three days behind it.
  const context = await browser.newContext({ viewport: NARROW });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByLabel('Le mot').fill(E2E_FIT_GROUP.code);
  await page.getByLabel('Ton nom').fill('Fit Étroit');
  await page.getByRole('button', { name: 'Entre' }).click();
  await expect(page.getByTestId('connection')).toBeVisible();
  await page.getByTestId('home-go').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: /^Les questions/ })
    .click();
  await page.getByTestId('prompt-body').waitFor();
  await page.waitForTimeout(300);

  // The count really is on the row: without it this test proves nothing.
  await expect(page.getByTestId('prompt-history')).toContainText(/[0-9]/);
  expect(await sideways(page, '[role="dialog"] > div:last-child')).toBe(0);
  expect(await sideways(page, 'html')).toBe(0);
  const row = await page.getByTestId('prompt-history').boundingBox();
  expect(row!.x + row!.width).toBeLessThanOrEqual(NARROW.width);

  await context.close();
});

test('the three answers fit a narrow phone in French', async ({ browser }) => {
  // "Je suis là · Peut-être · Je peux pas", three across a card on a 360px
  // phone. A button never wraps and the columns are `minmax(0, 1fr)`, so an
  // answer too long for its share does not widen the card — it is cut, and
  // nothing else in the suite would notice a man being asked "Je peux pa".
  const { context, page } = await narrow(browser, 'Fit Answers');
  await page.evaluate(() =>
    fetch('/api/night', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ night: { weekday: 4, time: '21:00', tz: 'America/Montreal' } }),
    }),
  );
  await expect(page.getByTestId('home-when')).toBeVisible();
  await page.waitForTimeout(200);

  for (const id of ['home-in', 'home-maybe', 'home-out']) {
    const cut = await page.getByTestId(id).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect({ id, cut }).toEqual({ id, cut: 0 });
  }
  expect(await sideways(page, '.home-answers')).toBe(0);
  // And measured against the SCREEN, not against `main.room`: the room is
  // `overflow-x: clip`, which makes its own scrollWidth equal its clientWidth
  // whatever is hanging off the side of it. A box that says it does not
  // overflow because it was told not to look proves nothing.
  expect(await past(page, '.home-answers')).toEqual([]);
  expect(await past(page, '.home-card')).toEqual([]);

  await context.close();
});

test('home fits the small phone with a full table and the night days away', async ({ browser }) => {
  // "Full table" shares the countdown's line, so the news costs no height —
  // when there IS a countdown. Further than three days out there is none,
  // and a row of its own put home past the bottom of this phone, for exactly
  // the group the line is about: four in, on a Sunday, for Thursday. The
  // fit above never had an RSVP on it, so it could not see this.
  const context = await browser.newContext({ viewport: SMALL, ...STILL });
  const page = await context.newPage();
  await comeIn(page, 'Fit Full');
  const weekday = (new Date().getDay() + 5) % 7;
  await page.evaluate(
    (weekday) =>
      fetch('/api/night', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ night: { weekday, time: '21:00', tz: 'America/Montreal' } }),
      }),
    weekday,
  );
  await expect(page.getByTestId('home-when')).toBeVisible();
  await expect(page.getByTestId('home-away')).toHaveCount(0);

  const seated = [];
  for (const name of ['Al', 'Bo', 'Cy', 'Di']) {
    const other = await browser.newContext();
    const res = await other.request.post('/api/join', {
      data: { code: E2E_FIT_GROUP.code, displayName: name },
    });
    expect(res.ok()).toBe(true);
    expect((await other.request.put('/api/rsvp', { data: { answer: 'in' } })).ok()).toBe(true);
    seated.push(other);
  }
  await expect(page.getByTestId('home-full')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('home-away')).toHaveCount(0);
  await page.waitForTimeout(300);

  expect(await overflow(page, '.home')).toBe(0);
  expect(await past(page, '.home-card')).toEqual([]);

  for (const other of seated) await other.close();
  await context.close();
});

test('the night sheet’s three answers share one row on the small phone', async ({ browser }) => {
  // The same control as home's card. Three separate buttons wrapped
  // two-and-one on a 390px phone, in both languages, which read as broken
  // under a card that had just shown the same question as one row.
  const context = await browser.newContext({ viewport: SMALL });
  const page = await context.newPage();
  await comeIn(page, 'Fit Sheet Answers');
  await page.getByTestId('dad-night').click();
  await expect(page.getByTestId('rsvp-out')).toBeVisible();
  await page.waitForTimeout(200);
  const rows = await Promise.all(
    ['rsvp-in', 'rsvp-maybe', 'rsvp-out'].map(async (id) => {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(SMALL.width);
      return Math.round(box.y);
    }),
  );
  expect(rows).toEqual([rows[0], rows[0], rows[0]]);
  await context.close();
});

test('settings and its device leaf fit the small phone, joined and creator, in both languages', async ({
  browser,
}) => {
  // Settings is a short list now (2026-11-02), each row a leaf, so the list
  // has room to spare; the leaf with the most rows in it — this device:
  // language, theme, text size, the reminder, another device — should still
  // fit without scrolling at the normal size. Measured for a joined dad and
  // for the creator, whose room leaf holds the word and the handover. The
  // creator has his own address, so opening a room here does not count
  // against the three a day the new-room spec spends.
  const creator = await browser.newContext({
    viewport: SMALL,
    extraHTTPHeaders: { 'CF-Connecting-IP': '10.9.9.9' },
  });
  const owner = await creator.newPage();
  await owner.goto('/');
  await owner.getByTestId('start-room').click();
  await owner.getByLabel('What to call it').fill('The Fit Owner');
  await owner.getByLabel('The word to get in').fill(`fit owner ${Date.now().toString(36)}`);
  await owner.getByLabel('Your name').fill('Fit Owner');
  await owner.getByTestId('open-room').click();
  await expect(owner.getByTestId('connection')).toHaveText(/here$/, { timeout: 20_000 });

  const joined = await browser.newContext({ viewport: SMALL });
  const dad = await joined.newPage();
  await comeIn(dad, 'Fit Joined');

  const content = '[role="dialog"] > div:last-child';
  const measured: string[] = [];
  for (const [who, page] of [
    ['creator', owner],
    ['joined', dad],
  ] as const) {
    for (const lang of ['en', 'fr'] as const) {
      await page.evaluate((l) => localStorage.setItem('dads.lang', l), lang);
      await page.reload();
      await expect(page.getByTestId('connection')).toBeVisible();
      await home(page);
      await page.getByTestId('home-settings').click();
      await expect(page.getByTestId('settings')).toBeVisible();
      await page.waitForTimeout(300);
      expect(await overflow(page, content), `${who} ${lang}: the list`).toBe(0);
      expect(await sideways(page, content), `${who} ${lang}: the list`).toBe(0);

      await page.getByTestId('settings-device').click();
      await expect(page.getByTestId('text-size')).toBeVisible();
      await page.waitForTimeout(300);
      measured.push(
        `${who} ${lang}: ${await page.evaluate((sel) => {
          // The leaf's own height against the room the sheet gives it.
          const el = document.querySelector(sel) as HTMLElement;
          const leaf = el.querySelector('[data-testid="settings-leaf-device"]') as HTMLElement;
          return `${Math.round(leaf.getBoundingClientRect().height)} of ${el.clientHeight}px`;
        }, content)}`,
      );
      expect(await overflow(page, content), `${who} ${lang}: this device`).toBe(0);
      expect(await sideways(page, content), `${who} ${lang}: this device`).toBe(0);
      await page.getByTestId('leaf-back').click();

      // The room's leaf: the creator's forms are one press away, a joined
      // dad is told whose they are.
      await page.getByTestId('settings-room').click();
      if (who === 'creator') {
        await page.getByTestId('room-owning').click();
        await expect(page.getByTestId('room-word')).toBeVisible();
      } else {
        await expect(page.getByTestId('rooms-owner')).toHaveCount(0);
        await expect(page.getByTestId('room-week')).toBeVisible();
      }
      expect(await sideways(page, content), `${who} ${lang}: the room`).toBe(0);
      await page.getByRole('button', { name: /^(Close|Ferme)$/ }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }
  console.log(`this device, 390×667, normal text: ${measured.join('; ')}`);
  await creator.close();
  await joined.close();
});

test('the glasses fitter fits a narrow phone in French', async ({ browser }) => {
  // The fitter is a popover thirteen rems wide, and its two buttons never
  // wrap: "Remets-les au milieu" beside "Enregistre" hung fifty pixels past
  // its edge. English fit by six pixels, which is why nobody saw it.
  const { context, page } = await narrow(browser, 'Fit Lunettes');
  await page.getByTestId('home-go').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: /^Réglages/ })
    .click();
  await page.getByTestId('settings-you').click();
  await page.setInputFiles('#face', 'public/icon-192.png');
  await page.getByTestId('glasses-open').click();
  await page.getByTestId('glasses-fit').click({ timeout: 15_000 });
  const fitter = page.getByTestId('glasses-fitter');
  await expect(fitter).toBeVisible();
  await page.waitForTimeout(200);

  expect(await past(page, '[data-testid="glasses-fitter"]')).toEqual([]);
  const box = (await fitter.boundingBox())!;
  for (const id of ['fit-save', 'fit-area', 'fit-size']) {
    const inside = (await page.getByTestId(id).boundingBox())!;
    expect({
      id,
      over: Math.max(0, Math.round(inside.x + inside.width - box.x - box.width)),
    }).toEqual({ id, over: 0 });
  }
  await context.close();
});

test('the calendar fits a narrow phone in French', async ({ browser }) => {
  // A month grid is the tallest thing in the app that is not a list, and this
  // is the state every group lands in: nothing on the books, nothing marked.
  // It has to fit without scrolling, because the question it asks is at the
  // top and the answer is at the bottom. Once dads have marked days the
  // shortlist under it may push past the fold, which is what a sheet's
  // scrolling content area is for.
  const { context, page } = await narrow(browser, 'Fit Calendar');
  // Every other test in this file sets a night on the shared group, and with
  // one on the books the sheet is the night rather than the calendar. Hence
  // the serial mode above: this clears it, and runs last.
  await page.evaluate(() =>
    fetch('/api/night', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ night: null }),
    }),
  );
  await expect(page.getByTestId('home-when')).toHaveCount(0);
  await page.getByTestId('dad-night').click();
  await expect(page.getByTestId('poll')).toBeVisible();
  await page.waitForTimeout(300);

  const content = '[role="dialog"] > div:last-child';
  expect({ down: await overflow(page, content) }).toEqual({ down: 0 });
  expect(await sideways(page, '.cal')).toBe(0);
  expect(await sideways(page, content)).toBe(0);
  // The grid and the row under it, against the screen itself. A `<Button>`
  // never wraps, so "La même soirée chaque semaine" in an implicit `auto`
  // grid column made the whole sheet wider than the phone — and the calendar
  // went with it, off the right-hand edge where nobody could reach Saturday.
  expect(await past(page, '.cal')).toEqual([]);
  expect(await past(page, '[data-testid="night-standing"]')).toEqual([]);

  await context.close();
});

test('home fits the small phone in French asking when the next one is', async ({ browser }) => {
  // With no night, the card lists the two days the most dads can do, one to
  // a line, each a calendar leaf with the faces of who can. "C'est quand la
  // prochaine ?" wraps to two lines in French, so this is the card at its
  // tallest. Runs after the calendar test, which cleared the night.
  const context = await browser.newContext({ viewport: SMALL });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByLabel('Le mot').fill(E2E_FIT_GROUP.code);
  await page.getByLabel('Ton nom').fill('Fit Prochaine');
  await page.getByRole('button', { name: 'Entre' }).click();
  await expect(page.getByTestId('connection')).toBeVisible();
  await page.evaluate(() =>
    fetch('/api/night', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ night: null }),
    }),
  );
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const voters = [];
  for (const [name, answer] of [
    ['Ann', 'in'],
    ['Bea', 'in'],
    ['Cat', 'maybe'],
  ] as const) {
    const other = await browser.newContext();
    await other.request.post('/api/join', {
      data: { code: E2E_FIT_GROUP.code, displayName: name },
    });
    await other.request.put('/api/poll', { data: { day: day(4), answer: 'in' } });
    await other.request.put('/api/poll', { data: { day: day(6), answer } });
    voters.push(other);
  }
  await page.reload();
  const best = page.getByTestId('home-poll-best');
  await expect(best).toBeVisible({ timeout: 15_000 });
  await expect(best.locator('li')).toHaveCount(2);
  await page.waitForTimeout(300);

  expect(await overflow(page, '.home')).toBe(0);
  expect(await past(page, '.home-card')).toEqual([]);

  for (const other of voters) await other.close();
  await context.close();
});

/**
 * The largest text size, stamped before anything loads, the way a dad who
 * picked it arrives: the pre-paint script reads it from storage.
 *
 * Marc asked (2026-11-01) for bigger words. Everything in rem grows with them,
 * and the floors of home's and the door's clamps are rem too — so these
 * measure rather than trust that the screens still fit.
 */
async function atLarger(browser: Browser, viewport: { width: number; height: number }) {
  const context = await browser.newContext({ viewport, ...STILL });
  await context.addInitScript(() => localStorage.setItem('dads.text', 'larger'));
  const page = await context.newPage();
  return { context, page };
}

test('the door fits the width of the small phone at the largest text size', async ({ browser }) => {
  // The door is a page that scrolls DOWN, and always did: 110px at the normal
  // size on this phone, 304px at the largest (measured 2026-11-01), because it
  // says what the app is before it asks for the word. What it may not do is
  // spill sideways, or put its language switch over its own name.
  const { context, page } = await atLarger(browser, SMALL);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-text', 'larger');
  await expect(page.getByLabel('The word')).toBeVisible();
  await page.waitForTimeout(300);
  const across = await page.evaluate(() => {
    const doc = document.scrollingElement as HTMLElement;
    return Math.max(0, doc.scrollWidth - window.innerWidth);
  });
  expect(across).toBe(0);
  for (const sel of ['main', 'form', '[data-testid="door-peek"]']) {
    expect(await past(page, sel)).toEqual([]);
  }
  const toggle = (await page.getByRole('group', { name: 'Language' }).boundingBox())!;
  const name = (await page.getByRole('heading', { level: 1, name: 'dads' }).boundingBox())!;
  const apart =
    toggle.x >= name.x + name.width ||
    name.y >= toggle.y + toggle.height ||
    toggle.y >= name.y + name.height;
  expect(apart, JSON.stringify({ toggle, name })).toBe(true);
  await context.close();
});

test('home fits the small phone at the largest text size', async ({ browser }) => {
  const { context, page } = await atLarger(browser, SMALL);
  await comeIn(page, 'Fit Larger');
  await expect(page.locator('html')).toHaveAttribute('data-text', 'larger');
  await page.waitForTimeout(300);
  expect(await overflow(page, '.home')).toBe(0);
  expect(await sideways(page, '.home')).toBe(0);
  expect(await sideways(page, 'main.room')).toBe(0);
  await context.close();
});

test('the room fits 390px in French at the largest text size', async ({ browser, baseURL }) => {
  // The line grid with a long name, the header, a reply's quote and a link's
  // card, at the largest size in the longer language: nothing hangs off the
  // side of the phone, and the page has nothing to scroll sideways.
  const { context, page } = await atLarger(browser, SMALL);
  await page.goto('/');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByLabel('Le mot').fill(E2E_FIT_GROUP.code);
  await page.getByLabel('Ton nom').fill('Barthélémy Plus Grand');
  await page.getByRole('button', { name: 'Entre' }).click();
  await expect(page.getByTestId('connection')).toBeVisible();
  await talk(page);
  const field = page.getByLabel('Dis quelque chose');
  await field.fill(`Une ligne assez longue pour voir le bout de la rangée ${baseURL}/`);
  await page.getByRole('button', { name: 'Envoie' }).click();
  const first = page.getByTestId('line').filter({ hasText: 'Une ligne assez longue' });
  await expect(first.getByTestId('link-card')).toBeVisible();
  await first.click({ button: 'right' });
  await page.getByTestId('line-reply').click();
  await field.fill('La réponse, avec la citation au-dessus');
  await page.getByRole('button', { name: 'Envoie' }).click();
  const answer = page.getByTestId('line').filter({ hasText: 'La réponse, avec' });
  await expect(answer.getByTestId('quote')).toBeVisible();
  await page.waitForTimeout(300);

  const across = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(across).toBe(0);
  const off = await page.evaluate(() => {
    const out: string[] = [];
    const sels = ['main.room header', '[data-testid="line"]', '[data-testid="quote"]'];
    for (const sel of [...sels, '[data-testid="link-card"]', '.who']) {
      for (const el of document.querySelectorAll(sel)) {
        const box = el.getBoundingClientRect();
        if (box.width === 0) continue;
        if (box.right > window.innerWidth + 1) {
          out.push(`${sel}: ${Math.round(box.right - window.innerWidth)}px past the right`);
        }
        if (box.left < -1) out.push(`${sel}: ${Math.round(-box.left)}px past the left`);
      }
    }
    return out;
  });
  expect(off).toEqual([]);
  await context.close();
});

test('a reminder that did not save costs home no height, in French', async ({ browser }) => {
  // The message stands in the offer's own row, because the card has about ten
  // pixels to spare on this phone. Last in the file: his answer to the night
  // stays on the group's card.
  const context = await browser.newContext({ viewport: SMALL, ...STILL });
  const page = await context.newPage();
  await canBeReminded(page, () => false);
  await comeIn(page, 'Fit Rappel');
  await page.evaluate(() => localStorage.setItem('dads.lang', 'fr'));
  await page.reload();
  await expect(page.getByTestId('home-who-coming')).not.toHaveText('…');
  await page.getByTestId('home-maybe').click();
  await expect(page.getByTestId('remind-offer')).toContainText('Rappelle-moi la veille');
  await page.waitForTimeout(300);
  const before = (await page.locator('.home-card').boundingBox())!;

  await page.getByTestId('remind-offer-yes').click();
  const alert = page.getByTestId('remind-offer').getByRole('alert');
  await expect(alert).toHaveText('Ça n’a pas enregistré. Réessaie.');
  await page.waitForTimeout(300);

  expect((await page.locator('.home-card').boundingBox())!.height).toBe(before.height);
  expect(await overflow(page, '.home')).toBe(0);
  expect(await sideways(page, '.home')).toBe(0);
  expect(await sideways(page, 'main.room')).toBe(0);
  expect(await past(page, '[data-testid="remind-offer"]')).toEqual([]);
  // The words themselves are whole, not cut to an ellipsis.
  const cut = await alert.locator('span').evaluate((el) => ({
    across: el.scrollWidth - el.clientWidth,
    down: el.scrollHeight - el.clientHeight,
  }));
  expect(cut).toEqual({ across: 0, down: 0 });
  await context.close();
});
