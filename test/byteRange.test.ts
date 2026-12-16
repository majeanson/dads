import { describe, expect, it } from 'vitest';
import { parseByteRange } from '../src/shared/byteRange';

describe('reading a Range header', () => {
  it('takes a closed range, both ends included', () => {
    expect(parseByteRange('bytes=0-1', 1000)).toEqual({ offset: 0, length: 2 });
    expect(parseByteRange('bytes=10-10', 1000)).toEqual({ offset: 10, length: 1 });
    expect(parseByteRange('Bytes=0-1', 1000)).toEqual({ offset: 0, length: 2 });
  });

  it('takes an open end as the rest of the file', () => {
    expect(parseByteRange('bytes=100-', 1000)).toEqual({ offset: 100, length: 900 });
    expect(parseByteRange('bytes=999-', 1000)).toEqual({ offset: 999, length: 1 });
  });

  it('takes a suffix from the end, and no more than there is', () => {
    expect(parseByteRange('bytes=-500', 1000)).toEqual({ offset: 500, length: 500 });
    expect(parseByteRange('bytes=-5000', 1000)).toEqual({ offset: 0, length: 1000 });
  });

  it('stops an end past the file at the last byte', () => {
    expect(parseByteRange('bytes=990-5000', 1000)).toEqual({ offset: 990, length: 10 });
    expect(parseByteRange('bytes=0-1000', 1000)).toEqual({ offset: 0, length: 1000 });
  });

  it('says when nothing in the file answers it', () => {
    for (const header of ['bytes=1000-', 'bytes=1000-1001', 'bytes=-0']) {
      expect(parseByteRange(header, 1000), header).toBe('unsatisfiable');
    }
    expect(parseByteRange('bytes=0-', 0)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=-1', 0)).toBe('unsatisfiable');
  });

  it('leaves the whole file to anything it does not read', () => {
    const unread = [
      '',
      'bytes',
      'bytes=',
      'bytes=-',
      'bytes=a-b',
      'bytes=1.5-3',
      'bytes=5-2',
      'bytes=--5',
      'items=0-1',
      'bytes=0-1,5-6',
    ];
    for (const header of unread) {
      expect(parseByteRange(header, 1000), header).toBeNull();
    }
  });
});
