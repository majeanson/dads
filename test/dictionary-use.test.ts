import { describe, expect, it } from 'vitest';
import { EN_KEYS } from '../src/shared/dictionary';

/**
 * Reads the app's own source and fails on a dictionary key nothing asks for.
 *
 * Every string ships to every phone, in both languages, and a control that is
 * reworked leaves its old words behind: fifteen had piled up by 2026-12-27.
 *
 * It is a grep, like `sql-audit.test.ts`. A key is in use when it appears
 * whole, in quotes; when `plural()` finishes it, in a template that starts
 * with the rest of it; or when it is under RUN_TIME below. The glob is
 * expanded once and cached: a NEW source file may not be seen locally until
 * this file changes.
 */
const files = (
  import.meta as unknown as { glob: (p: string[], o: object) => Record<string, string> }
).glob(['../src/**/*.{ts,tsx}', '!../src/shared/dictionary.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const source = Object.values(files).join('\n');

/**
 * Keys finished at run time: the prefix, and why. Keep each one narrow. Where
 * the prefix is a whole screen's (`call.`), name the endings, or every dead
 * key on that screen would pass.
 */
const RUN_TIME: Record<string, { ends?: string[]; why: string }> = {
  'sys.': { why: 'the room’s old lines, still in every archive; said.ts renders them' },
  'n.countdown_': { why: 'NightEditor: the unit, then plural()' },
  'glasses.': { why: 'GlassesPicker and Settings: one per GLASSES' },
  'colour.': { why: 'ColourPicker and Settings: one per colour, by number' },
  'picks.only_': { why: 'Picks and LineMenu: the filter and the three categories' },
  'picks.empty_': { why: 'Picks: the empty list, per category' },
  'find.only_': { why: 'Find: the filter' },
  'b.rating_': { why: 'Profile: his 1–5' },
  'p.yours_': { why: 'Poll: his own answer for a day' },
  'call.': { ends: ['denied', 'failed'], why: 'CallBar: the two states that did not open' },
  'pr.': { ends: ['in', 'maybe', 'out'], why: 'Profile: his answer for the night' },
  'start.': { ends: ['invite', 'days', 'hi'], why: 'Home: one per StartStep' },
};

/** Asked for by `nightWhen`, which lives in the dictionary, so not read here. */
const OWN_HELPERS = ['n.when', 'n.when_once'];

const inUse = (key: string): boolean => {
  if (["'", '"', '`'].some((q) => source.includes(q + key + q))) return true;
  const stem = key.replace(/_(one|other)$/, '');
  if (stem !== key && source.includes('`' + stem + '_${plural(')) return true;
  if (OWN_HELPERS.includes(key)) return true;
  return Object.entries(RUN_TIME).some(
    ([prefix, { ends }]) =>
      key.startsWith(prefix) && (!ends || ends.includes(key.slice(prefix.length))),
  );
};

describe('what the dictionary holds', () => {
  it('finds source to read', () => {
    expect(Object.keys(files).length).toBeGreaterThan(100);
    expect(Object.keys(files).filter((f) => f.endsWith('/dictionary.ts'))).toEqual([]);
  });

  it('is all asked for somewhere', () => {
    expect(
      EN_KEYS.filter((key) => !inUse(key)),
      'delete it from both languages, or explain in RUN_TIME',
    ).toEqual([]);
  });

  it('excuses no prefix that nothing builds any more', () => {
    const stale = Object.keys(RUN_TIME).filter((prefix) => !source.includes('`' + prefix));
    expect(stale, 'take it out of RUN_TIME').toEqual([]);
  });
});
