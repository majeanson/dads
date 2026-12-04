import { describe, expect, it } from 'vitest';

// The real files, read the way preview.test.ts and sql-audit read source in
// the worker pool (import.meta.glob takes literals only).
type Glob = { glob: (p: string[], o: object) => Record<string, string> };
const files = (import.meta as unknown as Glob).glob(
  ['../public/manifest.webmanifest', '../index.html'],
  { query: '?raw', import: 'default', eager: true },
);

const manifest = JSON.parse(files['../public/manifest.webmanifest']!) as {
  name: string;
  description: unknown;
  lang: string;
};
const shell = files['../index.html']!;

// The stranger walk (2026-11-29) met an install prompt that said nothing
// about what it was installing. The manifest now says the page's own
// sentence; this keeps the two from drifting apart.
describe('the install prompt’s sentence', () => {
  it('is the page’s own description', () => {
    expect(typeof manifest.description).toBe('string');
    expect((manifest.description as string).trim()).not.toBe('');
    const meta = shell.match(/<meta\s+name="description"\s+content="([^"]*)"/);
    expect(meta).not.toBeNull();
    expect(manifest.description).toBe(meta![1]);
  });

  it('is in English, under the app’s name', () => {
    expect(manifest.lang).toBe('en');
    expect(manifest.name).toBe('dads');
  });
});
