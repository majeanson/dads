/**
 * The box a clip takes on a line, from the shape it was sent with.
 *
 * A photo reserves its shape with width and height attributes and
 * `w-auto h-auto`, because an image with no bytes yet has no size of its own.
 * A video does: 300 by 150 until its metadata arrives, so the same attributes
 * gave every clip a short wide panel that jumped to its real shape a moment
 * later. So a clip with known dimensions is sized outright: the ratio it was
 * sent with, and a width that respects the photo's caps (16rem tall, 20rem
 * wide) and is never more than its own pixels. In rem, because the text size
 * setting scales the root and the caps grow with it, as `max-h-64` does.
 * "Never wider than its container" is the caller's `max-width: 100%`, which
 * shrinks the height with it through the ratio.
 *
 * Null without both dimensions (clips sent before 2026-12-17, files the
 * browser could not read): the caller keeps the old classes.
 */

/** `max-h-64` and `max-w-80`, in rem. */
const MAX_TALL_REM = 16;
const MAX_WIDE_REM = 20;

export interface ClipBox {
  width: string;
  aspectRatio: string;
}

export function clipBox(
  width: number | null | undefined,
  height: number | null | undefined,
): ClipBox | null {
  if (!usable(width) || !usable(height)) return null;
  // The widest it may be before it is too tall, rounded down a hair so the
  // height never comes out a fraction over the cap.
  const byHeight = Math.floor(((MAX_TALL_REM * width) / height) * 1000) / 1000;
  return {
    width: `min(${width}px, ${Math.min(MAX_WIDE_REM, byHeight)}rem)`,
    aspectRatio: `${width} / ${height}`,
  };
}

function usable(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}
