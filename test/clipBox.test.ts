import { describe, expect, it } from 'vitest';
import { clipBox } from '../src/web/clipBox';

/** A clip keeps one size from first paint through load (2026-12-17). */
describe('a clip box', () => {
  it('a tall clip is held to 16rem high', () => {
    // 1080×1920: 16rem tall is 9rem wide.
    expect(clipBox(1080, 1920)).toEqual({
      width: 'min(1080px, 9rem)',
      aspectRatio: '1080 / 1920',
    });
  });

  it('a wide clip is held to 20rem wide', () => {
    expect(clipBox(1920, 1080)).toEqual({
      width: 'min(1920px, 20rem)',
      aspectRatio: '1920 / 1080',
    });
  });

  it('a small clip is never scaled above its own pixels', () => {
    expect(clipBox(120, 160)).toEqual({ width: 'min(120px, 12rem)', aspectRatio: '120 / 160' });
  });

  it('never comes out a fraction over the height cap', () => {
    // 16 × 1000 / 1777 = 9.00393…, rounded down.
    expect(clipBox(1000, 1777)?.width).toBe('min(1000px, 9.003rem)');
  });

  it('without both dimensions there is no box, and the old classes stay', () => {
    expect(clipBox(null, null)).toBeNull();
    expect(clipBox(1080, null)).toBeNull();
    expect(clipBox(undefined, 1920)).toBeNull();
    expect(clipBox(0, 1920)).toBeNull();
    expect(clipBox(Number.NaN, 1920)).toBeNull();
  });
});
