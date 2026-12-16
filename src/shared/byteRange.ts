/**
 * What a `Range` header asks for, against a file of a known size.
 *
 * One range only, which is all a phone's player ever sends. Anything else —
 * another unit, several ranges, a header that does not parse — is `null`, and
 * the answer is the whole file: a server may always ignore a `Range`, and a
 * file served whole beats one refused over a header.
 *
 * Pure, so the edges are tested without a bucket.
 */

export type ByteRange = { offset: number; length: number } | 'unsatisfiable' | null;

export function parseByteRange(header: string, size: number): ByteRange {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (match === null) return null;
  const first = match[1]!;
  const last = match[2]!;

  if (first === '') {
    if (last === '') return null;
    // `-500` is the last five hundred bytes, not the first.
    const length = Math.min(Number(last), size);
    return length === 0 ? 'unsatisfiable' : { offset: size - length, length };
  }

  const offset = Number(first);
  // Backwards is malformed, wherever it points.
  if (last !== '' && Number(last) < offset) return null;
  if (offset >= size) return 'unsatisfiable';
  const end = last === '' ? size - 1 : Math.min(Number(last), size - 1);
  return { offset, length: end - offset + 1 };
}
