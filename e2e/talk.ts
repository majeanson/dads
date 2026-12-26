import { expect, type Page } from '@playwright/test';

/**
 * Into the conversation, from wherever he is.
 *
 * The app opens on home — when the night is, and the way in — and the
 * conversation is one tap past it. Idempotent on purpose: most of these suites
 * walk through several screens and it must not matter whether a given step
 * left him on home or already inside.
 *
 * It waits for the room to BE there before deciding, rather than asking
 * whether the way in is visible this instant: after a reload the app is still
 * booting, an immediate `isVisible()` is false for a screen that is about to
 * paint, and the helper then quietly did nothing — leaving the caller
 * asserting against a conversation still behind `display: none`.
 *
 * Which screen is showing is read off `data-view` rather than off a control
 * with a name. A dad can read this room in French, and a helper that waits for
 * "Say something" waits for ever in a room that says "Dis quelque chose".
 */
export async function talk(page: Page): Promise<void> {
  const room = page.locator('main.room');
  await expect(room).toBeVisible();
  if ((await room.getAttribute('data-view')) === 'home') {
    await page.getByTestId('home-go').click();
  }
  await expect(room).toHaveAttribute('data-view', 'talk');
}

/**
 * To the menu, from wherever he is.
 *
 * The rows live only behind the conversation's Menu button (2026-09-25:
 * home holds the night, the way in and Settings in its corner), so this
 * steps in first. The `Rooms` navigation is there afterwards, which is what
 * a caller should scope its next click to.
 */
export async function menu(page: Page): Promise<void> {
  await talk(page);
  await page.getByRole('button', { name: 'Menu' }).click();
}

/** Settings, from home's corner, on its first screen: the short list. */
export async function settings(page: Page): Promise<void> {
  await home(page);
  await page.getByTestId('home-settings').click();
  await expect(page.getByTestId('settings')).toBeVisible();
}

/** The invite, which lives inside Settings. */
export async function invite(page: Page): Promise<void> {
  await settings(page);
  await page.getByTestId('settings-invite').click();
}

/**
 * The leaves of Settings (2026-11-02): him (name, face, glasses, colour), the
 * room (the three switches and the creator's controls) and this device
 * (language, theme, text size, the reminder, another device).
 */
export async function you(page: Page): Promise<void> {
  await settings(page);
  await page.getByTestId('settings-you').click();
  await expect(page.getByTestId('settings-leaf-you')).toBeVisible();
}

export async function thisRoom(page: Page): Promise<void> {
  await settings(page);
  await page.getByTestId('settings-room').click();
  await expect(page.getByTestId('settings-leaf-room')).toBeVisible();
}

export async function device(page: Page): Promise<void> {
  await settings(page);
  await page.getByTestId('settings-device').click();
  await expect(page.getByTestId('settings-leaf-device')).toBeVisible();
}

/**
 * A phone that can be offered the reminder and has never been asked.
 *
 * Headless Chromium reports notifications as denied and has no push service,
 * and the local Worker has no VAPID keys, so the browser's half is faked:
 * what is under test is what the screen says when the save goes wrong.
 * `save` is asked, on every POST, whether it goes through; a page that sets
 * `e2e.permission` in localStorage answers the browser's question with that.
 */
export async function canBeReminded(page: Page, save: () => boolean): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    Notification.requestPermission = async () =>
      (localStorage.getItem('e2e.permission') ?? 'granted') as NotificationPermission;
    PushManager.prototype.getSubscription = async () => null;
    PushManager.prototype.subscribe = async () =>
      ({
        toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-remind' }),
      }) as PushSubscription;
  });
  await page.route('**/api/push*', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { key: 'BKey', known: false } });
    }
    return save() ? route.fulfill({ json: { ok: true } }) : route.fulfill({ status: 500 });
  });
}

/** Back to home, from wherever he is. Idempotent, like `talk`. */
export async function home(page: Page): Promise<void> {
  const room = page.locator('main.room');
  await expect(room).toBeVisible();
  if ((await room.getAttribute('data-view')) === 'talk') {
    await page.getByTestId('go-home').click();
  }
  await expect(room).toHaveAttribute('data-view', 'home');
}

/**
 * Into the night sheet. The night lives on home's card and nowhere else —
 * there is no menu row for it on either screen — so this goes home first.
 */
export async function night(page: Page): Promise<void> {
  await home(page);
  await page.getByTestId('dad-night').click();
}
