import type { JoinFailure } from './api';
import { plural, type Key, type T } from './i18n';

// One message for a wrong code and for a code that belongs to no group: the
// door must not tell a stranger whether he is close.
const MESSAGES: Record<string, Key> = {
  bad_code: 'join.bad_code',
  missing_code: 'join.missing_code',
  missing_name: 'join.missing_name',
  name_too_long: 'join.name_too_long',
  unknown: 'join.unknown',
};

/** Why a join did not work, in words: the door's, and "Join another room"'s. */
export function joinMessage(t: T, lang: 'en' | 'fr', failure: JoinFailure): string {
  if (failure.error === 'too_many_attempts') {
    const minutes = Math.max(1, Math.ceil((failure.retryAfterSeconds ?? 60) / 60));
    return t(`join.too_many_${plural(lang, minutes)}`, { n: minutes });
  }
  return t(MESSAGES[failure.error] ?? 'join.unknown');
}
