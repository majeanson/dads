import { describe, expect, it } from 'vitest';
import { dueTimes, filledTimes } from '../src/web/quietTimes';

/** The quiet-hours fields: what he is typing, and when it is a time. */
describe('a quiet-hours draft', () => {
  const saved = { from: '22:00', to: '07:00' };

  it('sends a whole time that is not the saved one', () => {
    const draft = { from: '23:30', to: '07:00' };
    expect(dueTimes(draft, saved)).toEqual(draft);
  });

  it('sends nothing when nothing changed', () => {
    expect(dueTimes(null, saved)).toBeNull();
    expect(dueTimes({ ...saved }, saved)).toBeNull();
  });

  it('never sends a cleared field, whatever the other one says', () => {
    expect(dueTimes({ from: '', to: '08:00' }, saved)).toBeNull();
    expect(dueTimes({ from: '23:30', to: '' }, saved)).toBeNull();
  });

  it('puts an end left empty back, and keeps the other', () => {
    expect(filledTimes({ from: '', to: '08:00' }, saved)).toEqual({ from: '22:00', to: '08:00' });
    expect(filledTimes({ from: '23:30', to: '' }, saved)).toEqual({ from: '23:30', to: '07:00' });
  });
});
