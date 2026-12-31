import type { DadNight } from '../shared/dadNight';
import type { EventInput, EventsState } from '../shared/events';
import type { PickCategory } from '../shared/pickCategories';
import type { PickItem } from '../shared/picks';
import type { Found, GlassesFit, RoomsOpen } from '../shared/protocol';

/** A night as the client sends it: the zone is omitted when the group already
 * has one, so the server keeps it rather than adopting the editor's. */
export type NightInput = Omit<DadNight, 'tz'> & { tz: string | null };

export interface Session {
  group: {
    id: string;
    slug: string;
    name: string;
    dadNight: DadNight | null;
    rooms: RoomsOpen;
    /** The member who opened the room, and the only one whose switches these
     * are. Null for a room made before rooms had creators: then they are
     * everybody's, as they were. */
    createdBy: string | null;
  };
  member: { id: string; displayName: string };
}

export type JoinError =
  'bad_code' | 'missing_code' | 'missing_name' | 'name_too_long' | 'too_many_attempts' | 'unknown';

export interface JoinFailure {
  error: JoinError;
  retryAfterSeconds?: number;
}

const DEVICE_TOKEN_KEY = 'dads.deviceToken';

/**
 * The device token is the belt to the cookie's braces: if the cookie is lost,
 * this is what tells the server the returning browser is the same dad rather
 * than a second member with the same name. Storage can throw in a locked-down
 * browser, and a dad who cannot read it simply gets a new identity — annoying,
 * never broken.
 */
function readDeviceToken(): string | undefined {
  try {
    return localStorage.getItem(DEVICE_TOKEN_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function writeDeviceToken(token: string): void {
  try {
    localStorage.setItem(DEVICE_TOKEN_KEY, token);
  } catch {
    // ignored on purpose: see readDeviceToken
  }
}

export async function fetchSession(): Promise<Session | null> {
  const res = await fetch('/api/me');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`GET /api/me ${res.status}`);
  return (await res.json()) as Session;
}

export async function join(
  code: string,
  displayName: string,
  invite?: string,
): Promise<{ ok: true; session: Session } | { ok: false; failure: JoinFailure }> {
  const res = await fetch('/api/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, invite, displayName, deviceToken: readDeviceToken() }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Partial<JoinFailure>;
    return {
      ok: false,
      failure: { error: body.error ?? 'unknown', retryAfterSeconds: body.retryAfterSeconds },
    };
  }

  const body = (await res.json()) as Session & { deviceToken: string };
  writeDeviceToken(body.deviceToken);
  return { ok: true, session: { group: body.group, member: body.member } };
}

/** What can go wrong opening a room. */
export type CreateError =
  | 'missing_room_name'
  | 'room_name_too_long'
  | 'code_too_short'
  | 'code_too_long'
  | 'code_taken'
  | 'missing_name'
  | 'name_too_long'
  | 'too_many_rooms'
  | 'too_many_attempts'
  | 'unknown';

/**
 * Open a room of your own, and walk straight into it.
 *
 * One call, not two: the room and its first member are made together and the
 * cookie comes back with them, so a man who has just named his room is not
 * then asked to type its word to get in.
 */
export async function createRoom(
  name: string,
  code: string,
  displayName: string,
): Promise<
  { ok: true; session: Session } | { ok: false; error: CreateError; retryAfterSeconds?: number }
> {
  const res = await fetch('/api/rooms/new', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, code, displayName, deviceToken: readDeviceToken() }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: CreateError;
      retryAfterSeconds?: number;
    };
    return { ok: false, error: body.error ?? 'unknown', retryAfterSeconds: body.retryAfterSeconds };
  }
  const body = (await res.json()) as Session & { deviceToken: string };
  writeDeviceToken(body.deviceToken);
  return { ok: true, session: { group: body.group, member: body.member } };
}

/**
 * A link to hand a dad, minted fresh each time the sheet is opened. The token
 * comes back once and is never stored here: the link IS the secret, and the
 * place for it is his messages app, not our localStorage.
 */
export async function createInvite(lang: 'en' | 'fr'): Promise<{ url: string; expiresAt: number }> {
  // His language goes with it: the link's preview speaks it.
  const res = await fetch('/api/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  if (!res.ok) throw new Error(`POST /api/invite ${res.status}`);
  const body = (await res.json()) as { token: string; expiresAt: number };
  return { url: `${location.origin}/i/${body.token}`, expiresAt: body.expiresAt };
}

/** What can go wrong changing a room's word. */
export type WordError =
  'code_too_short' | 'code_too_long' | 'code_taken' | 'not_yours' | 'too_many_attempts' | 'unknown';

/**
 * Change the word that opens this room. The creator's, like the switches.
 *
 * There is no "current word" to show anywhere in this app: it is kept as a
 * PBKDF2 hash and nothing knows the plaintext. This only ever sets a new one,
 * and the invite links that were out die with it.
 */
export async function setRoomWord(
  code: string,
): Promise<{ ok: true } | { ok: false; error: WordError }> {
  const res = await fetch('/api/rooms/word', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { error?: WordError };
  return { ok: false, error: body.error ?? 'unknown' };
}

/** Hand the room to another dad. One way: getting it back is him handing it
 * over. */
export async function handRoom(memberId: string): Promise<void> {
  const res = await fetch('/api/rooms/owner', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId }),
  });
  if (!res.ok) throw new Error(`PUT /api/rooms/owner ${res.status}`);
}

/** Take a dad out of the room. The creator's; throws on refusal. */
export async function removeMember(memberId: string): Promise<void> {
  const res = await fetch('/api/rooms/remove', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId }),
  });
  if (!res.ok) throw new Error(`POST /api/rooms/remove ${res.status}`);
}

/** End the room with everything in it. The creator's; the name has to match.
 * Like leaving, the page is on its way to the door, so the room closing his
 * socket is expected. */
export async function deleteRoom(name: string): Promise<'deleted' | 'wrong_name' | 'failed'> {
  leaving = true;
  const res = await fetch('/api/rooms/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).catch(() => null);
  if (res?.ok) return 'deleted';
  leaving = false;
  const body = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
  return body?.error === 'wrong_name' ? 'wrong_name' : 'failed';
}

/** Walk out of this room. A creator with others still in it is asked to hand
 * it on first. */
export async function leaveRoom(): Promise<'left' | 'hand_over_first' | 'failed'> {
  leaving = true;
  const res = await fetch('/api/rooms/leave', { method: 'POST' }).catch(() => null);
  if (res?.ok) return 'left';
  leaving = false;
  return res?.status === 409 ? 'hand_over_first' : 'failed';
}

/** He is walking out himself, so the room closing his socket is expected and
 * the page is already on its way somewhere: no "you're no longer in" door. */
let leaving = false;
export function leavingRoom(): boolean {
  return leaving;
}

/** A room this device is in. */
export interface MyRoom {
  id: string;
  name: string;
  slug: string;
  /** What he is called in that one. */
  displayName: string;
  current: boolean;
}

/**
 * Every room this browser belongs to, newest first.
 *
 * The device token is the credential, exactly as it is at the door: it is
 * what says a browser is a man who already joined. The cookie is no use for
 * this — it names one room, and the question is which others there are.
 *
 * Throws when it could not be read: an empty list means a phone in no room.
 */
export async function fetchMyRooms(): Promise<MyRoom[]> {
  const res = await fetch('/api/rooms/mine', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceToken: readDeviceToken() }),
  });
  if (!res.ok) throw new Error(`POST /api/rooms/mine ${res.status}`);
  return ((await res.json()) as { rooms: MyRoom[] }).rooms;
}

/** Move this browser to another of his rooms. The caller reloads: the socket,
 * the session and everything read from them are keyed to the group. */
export async function switchRoom(groupId: string): Promise<boolean> {
  const res = await fetch('/api/rooms/switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groupId, deviceToken: readDeviceToken() }),
  });
  return res.ok;
}

/** Signs this device out. Throws on failure: the cookie is still there, and a
 * reload would bring him straight back in. */
export async function leave(): Promise<void> {
  const res = await fetch('/api/leave', { method: 'POST' });
  if (!res.ok) throw new Error(`POST /api/leave ${res.status}`);
}

/**
 * Any dad can set the group's night; the room sends every open screen the new
 * one, and says nothing in the conversation. Throws on failure so the caller
 * can say so rather than silently doing nothing.
 */
export async function setNight(night: NightInput | null): Promise<void> {
  const res = await fetch('/api/night', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ night }),
  });
  if (!res.ok) throw new Error(`PUT /api/night ${res.status}`);
}

/** What a dad can answer, on the night and on the calendar that picks it. */
export type Answer = 'in' | 'maybe' | 'out';

export interface Rsvp {
  memberId: string;
  name: string;
  answer: Answer;
}

export interface NightItem {
  id: string;
  memberId: string;
  name: string;
  body: string;
}

export interface NightState {
  /** The instant the evening being answered starts, or null if there is no
   * night set. Decided by the server, never by this clock. */
  occurrence: number | null;
  answers: Rsvp[];
  items: NightItem[];
}

export async function fetchNight(): Promise<NightState> {
  const res = await fetch('/api/night');
  if (!res.ok) throw new Error(`GET /api/night ${res.status}`);
  return (await res.json()) as NightState;
}

export async function setRsvp(answer: Answer): Promise<NightState> {
  const res = await fetch('/api/rsvp', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answer }),
  });
  if (!res.ok) throw new Error(`PUT /api/rsvp ${res.status}`);
  return (await res.json()) as NightState;
}

export interface DayVote {
  memberId: string;
  name: string;
  answer: Answer;
}

export interface PollState {
  /** Whether the group is being asked when the next one is — which is exactly
   * when it has no night still to come. Decided by the server. */
  open: boolean;
  /** Today as the GROUP's calendar reads it. A phone in another country must
   * not be able to vote on a day that is already over back home. */
  today: string;
  /** The hour the lock-in offers, which is the one they last used. */
  time: string;
  days: { day: string; votes: DayVote[] }[];
}

export async function fetchPoll(): Promise<PollState> {
  const res = await fetch('/api/poll');
  if (!res.ok) throw new Error(`GET /api/poll ${res.status}`);
  return (await res.json()) as PollState;
}

/** A mark on one day, or `null` to take it off — which is a different thing
 * from "can't": one is a man who has not looked at that day. */
export async function setVote(day: string, answer: Answer | null): Promise<PollState> {
  const res = await fetch('/api/poll', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day, answer }),
  });
  if (!res.ok) throw new Error(`PUT /api/poll ${res.status}`);
  return (await res.json()) as PollState;
}

/** That's the night. Any dad may, and the room says who did. */
export async function pickDay(day: string, time: string): Promise<PollState> {
  const res = await fetch('/api/poll/pick', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day, time }),
  });
  if (!res.ok) throw new Error(`POST /api/poll/pick ${res.status}`);
  return ((await res.json()) as { poll: PollState }).poll;
}

/** Something to get into on the night. Anyone may add; the room hears it. */
export async function addNightItem(body: string): Promise<NightState> {
  const res = await fetch('/api/night-item', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw new Error(`POST /api/night-item ${res.status}`);
  return (await res.json()) as NightState;
}

/** Taking your own back. The server only lets a man remove what he wrote. */
export async function removeNightItem(id: string): Promise<NightState> {
  const res = await fetch(`/api/night-item?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`DELETE /api/night-item ${res.status}`);
  return (await res.json()) as NightState;
}

/** What the group has open. Any dad may change it; everyone sees it. */
export async function setRooms(rooms: Partial<RoomsOpen>): Promise<void> {
  const res = await fetch('/api/rooms', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(rooms),
  });
  if (!res.ok) throw new Error(`PUT /api/rooms ${res.status}`);
}

export interface Prompt {
  /** The French of it, or null for one a dad wrote himself. */
  bodyFr?: string | null;
  id: string;
  body: string;
  groupId: string | null;
  authorName: string | null;
}

export interface PoolEntry extends Prompt {
  timesAsked: number;
  lastAsked: string | null;
  answers: number;
}

export interface HistoryEntry {
  bodyFr?: string | null;
  day: string;
  promptId: string;
  body: string;
  answers: number;
}

export interface TodaysPrompt {
  day: string;
  prompt: Prompt;
  answered: boolean;
}

export interface PromptAnswer {
  id: string;
  body: string;
  createdAt: number;
  name: string;
}

export async function fetchTodaysPrompt(): Promise<TodaysPrompt | null> {
  const res = await fetch('/api/prompt');
  if (!res.ok) throw new Error(`GET /api/prompt ${res.status}`);
  const body = (await res.json()) as Partial<TodaysPrompt>;
  return body.prompt ? (body as TodaysPrompt) : null;
}

/** Skip today's question. `null` when it cannot be skipped: somebody has
 * answered it already, or the call failed. */
export async function anotherPrompt(): Promise<TodaysPrompt | null> {
  const res = await fetch('/api/prompt/another', { method: 'POST' });
  if (!res.ok) return null;
  const body = (await res.json()) as Partial<TodaysPrompt>;
  return body.prompt ? (body as TodaysPrompt) : null;
}

/** The host picks today's question. `null` when it cannot be changed:
 * somebody has answered, or it is not his to choose. */
export async function choosePrompt(promptId: string): Promise<TodaysPrompt | null> {
  const res = await fetch('/api/prompt/choose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ promptId }),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as Partial<TodaysPrompt>;
  return body.prompt ? (body as TodaysPrompt) : null;
}

export async function fetchPrompts(): Promise<{
  today: { day: string; prompt: Prompt } | null;
  pool: PoolEntry[];
  history: HistoryEntry[];
}> {
  const res = await fetch('/api/prompts');
  if (!res.ok) throw new Error(`GET /api/prompts ${res.status}`);
  return (await res.json()) as {
    today: { day: string; prompt: Prompt } | null;
    pool: PoolEntry[];
    history: HistoryEntry[];
  };
}

export async function fetchPromptAnswers(promptId: string): Promise<PromptAnswer[]> {
  const res = await fetch(`/api/prompt-answers?promptId=${encodeURIComponent(promptId)}`);
  if (!res.ok) throw new Error(`GET /api/prompt-answers ${res.status}`);
  return ((await res.json()) as { answers: PromptAnswer[] }).answers;
}

export type AddPromptResult =
  | { ok: true; prompt: PoolEntry }
  | { ok: false; error: 'empty' | 'too_long' | 'already_asked' | 'unknown' };

export async function addPrompt(body: string): Promise<AddPromptResult> {
  const res = await fetch('/api/prompts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (res.ok) return { ok: true, prompt: ((await res.json()) as { prompt: PoolEntry }).prompt };
  const failure = (await res.json().catch(() => ({}))) as {
    error?: 'empty' | 'too_long' | 'already_asked';
  };
  return { ok: false, error: failure.error ?? 'unknown' };
}

export type Outcome = 'pending' | 'done' | 'missed';

export interface BoardRow {
  memberId: string;
  name: string;
  checkIn: { rating: number; note: string } | null;
  commitment: { body: string; outcome: Outcome; reflection: string } | null;
}

export interface BoardData {
  week: string;
  weeks: { week: string; rows: BoardRow[] }[];
  pending: { week: string; body: string } | null;
  you: string;
}

export async function fetchBoard(): Promise<BoardData> {
  const res = await fetch('/api/board');
  if (!res.ok) throw new Error(`GET /api/board ${res.status}`);
  return (await res.json()) as BoardData;
}

export async function saveCheckIn(rating: number, note: string): Promise<void> {
  const res = await fetch('/api/check-in', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating, note }),
  });
  if (!res.ok) throw new Error(`PUT /api/check-in ${res.status}`);
}

export async function saveCommitment(body: string): Promise<void> {
  const res = await fetch('/api/commitment', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw new Error(`PUT /api/commitment ${res.status}`);
}

export async function saveCommitmentOutcome(
  week: string,
  outcome: 'done' | 'missed',
  reflection: string,
): Promise<void> {
  const res = await fetch('/api/commitment-outcome', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ week, outcome, reflection }),
  });
  if (!res.ok) throw new Error(`PUT /api/commitment-outcome ${res.status}`);
}

export interface TableInfo {
  code: string;
  embedUrl: string;
  shareUrl: string;
}

export async function fetchTable(): Promise<TableInfo> {
  const res = await fetch('/api/table');
  if (!res.ok) throw new Error(`GET /api/table ${res.status}`);
  return (await res.json()) as TableInfo;
}

/** Move the group to a clean table. Everybody else hears it as a stir. */
export async function newTable(): Promise<TableInfo> {
  const res = await fetch('/api/table/new', { method: 'POST' });
  if (!res.ok) throw new Error(`POST /api/table/new ${res.status}`);
  return (await res.json()) as TableInfo;
}

export interface Todo {
  /** Today's question is unanswered by you. */
  prompt: boolean;
  /** Your week is blank, or last week's commitment is still open. */
  board: boolean;
}

export async function fetchTodo(): Promise<Todo> {
  const res = await fetch('/api/todo');
  if (!res.ok) throw new Error(`GET /api/todo ${res.status}`);
  return (await res.json()) as Todo;
}

/** One thing the room still holds, newest first (`GET /api/media-list`). */
export interface Held {
  id: string;
  name: string;
  contentType: string;
  width: number | null;
  height: number | null;
  memberId: string | null;
  createdAt: number;
  kept: boolean;
}

/** Every picture on the shelf: the album. Voice notes and the like are left out. */
export async function fetchAlbum(): Promise<Held[]> {
  const res = await fetch('/api/media-list');
  if (!res.ok) throw new Error(`GET /api/media-list ${res.status}`);
  const { media } = (await res.json()) as { media: Held[] };
  return media.filter((m) => m.contentType.startsWith('image/'));
}

export type PicksOnly = 'all' | 'watch' | 'listen' | 'read';

/** What the room has recommended: lines holding a link to watch, hear or read. */
export async function fetchPicks(only: PicksOnly): Promise<PickItem[]> {
  const narrow = only === 'all' ? '' : `?only=${only}`;
  const res = await fetch(`/api/picks${narrow}`);
  if (!res.ok) throw new Error(`GET /api/picks ${res.status}`);
  return ((await res.json()) as { picks: PickItem[] }).picks;
}

/** Put a line on the list by hand. Not optimistic: true only if the room took it. */
export async function addPick(id: string, category: PickCategory): Promise<boolean> {
  try {
    const res = await fetch('/api/picks', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, category }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Take his own line off the list. The line stays in the conversation. */
export async function removePick(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/picks?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    return res.ok;
  } catch {
    return false;
  }
}

export interface PresenceEvent {
  name: string;
  kind: 'in' | 'out';
  at: number;
}

import type { Profile } from '../shared/profile';
export type { Profile };

/** 'gone' is the Worker's 404: he has left the room, and asking again cannot
 * help. Anything else that went wrong throws. */
export async function fetchProfile(memberId: string): Promise<Profile | 'gone'> {
  const res = await fetch(`/api/profile?member=${encodeURIComponent(memberId)}`);
  if (res.status === 404) return 'gone';
  if (!res.ok) throw new Error(`GET /api/profile ${res.status}`);
  return (await res.json()) as Profile;
}

export async function fetchPresence(): Promise<PresenceEvent[]> {
  const res = await fetch('/api/presence');
  if (!res.ok) throw new Error(`GET /api/presence ${res.status}`);
  return ((await res.json()) as { events: PresenceEvent[] }).events;
}

export type { Found } from '../shared/protocol';

/**
 * A line, found again.
 *
 * Against D1 rather than against what is loaded: the conversation on the
 * screen is the last five hundred lines, and the whole point of looking
 * something up is that it is older than that.
 */
export type FindOnly = 'all' | 'mine' | 'photos';

export async function findLines(q: string, only: FindOnly, signal?: AbortSignal): Promise<Found[]> {
  const narrow = only === 'all' ? '' : `&only=${only}`;
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}${narrow}`, { signal });
  if (!res.ok) throw new Error(`GET /api/search ${res.status}`);
  return ((await res.json()) as { results: Found[] }).results;
}

/**
 * A dad's own name, changed after the door.
 *
 * It was settable exactly once, and changing it meant signing out and
 * rejoining — which in this app means arriving as a stranger with none of
 * your history. The room re-stamps his open sockets and tells every phone
 * who he is now, so his old lines carry the new name too.
 */
export async function setMyName(name: string): Promise<void> {
  const res = await fetch('/api/me/name', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(`PUT /api/me/name ${res.status}`);
}

/** Which pair of glasses he wears. The room tells every phone. */
export async function setMyGlasses(glasses: string): Promise<void> {
  const res = await fetch('/api/me/glasses', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ glasses }),
  });
  if (!res.ok) throw new Error(`PUT /api/me/glasses ${res.status}`);
}

/** The colour he is shown in, 1 to six, or null for the one his id gives. */
export async function setMyColour(colour: number | null): Promise<void> {
  const res = await fetch('/api/me/colour', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ colour }),
  });
  if (!res.ok) throw new Error(`PUT /api/me/colour ${res.status}`);
}

/** A link that brings another of his devices in as him. Good for ten minutes. */
export async function createDeviceLink(): Promise<{ url: string; expiresAt: number }> {
  const res = await fetch('/api/link', { method: 'POST' });
  if (!res.ok) throw new Error(`POST /api/link ${res.status}`);
  const body = (await res.json()) as { token: string; expiresAt: number };
  return { url: `${location.origin}/#link=${body.token}`, expiresAt: body.expiresAt };
}

/** Spend a link from another device. True: this device is him now. */
export async function claimDeviceLink(token: string): Promise<boolean> {
  const res = await fetch('/api/link/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, deviceToken: readDeviceToken() }),
  });
  if (!res.ok) return false;
  writeDeviceToken(((await res.json()) as { deviceToken: string }).deviceToken);
  return true;
}

/** The new device asks to be let in as a dad that exists: a code to show. */
export async function startPair(): Promise<{ code: string; poll: string; expiresAt: number }> {
  const res = await fetch('/api/pair', { method: 'POST' });
  if (!res.ok) throw new Error(`POST /api/pair ${res.status}`);
  return (await res.json()) as { code: string; poll: string; expiresAt: number };
}

/** 'pending' until a device says yes, 'in' once this one is him, 'gone' if it
 * ran out. Only the 404 means gone; anything else throws, and is asked again. */
export async function pollPair(poll: string): Promise<'pending' | 'in' | 'gone'> {
  const res = await fetch('/api/pair/poll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ poll, deviceToken: readDeviceToken() }),
  });
  if (res.status === 202) return 'pending';
  if (res.status === 404) return 'gone';
  if (!res.ok) throw new Error(`POST /api/pair/poll ${res.status}`);
  writeDeviceToken(((await res.json()) as { deviceToken: string }).deviceToken);
  return 'in';
}

export type PairApproval =
  | { result: 'ok' | 'bad_code' | 'failed' }
  | { result: 'too_many_attempts'; retryAfterSeconds?: number };

/** From a device that is already him: the one showing this code is me. Never
 * rejects: only the Worker can say a code is wrong, a dropped request cannot. */
export async function approvePair(code: string): Promise<PairApproval> {
  try {
    const res = await fetch('/api/pair/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (res.ok) return { result: 'ok' };
    if (res.status === 404 || res.status === 400) return { result: 'bad_code' };
    if (res.status !== 429) return { result: 'failed' };
    const body = (await res.json().catch(() => ({}))) as { retryAfterSeconds?: number };
    return { result: 'too_many_attempts', retryAfterSeconds: body.retryAfterSeconds };
  } catch {
    return { result: 'failed' };
  }
}

/** Where his glasses sit on his photo, or null for the default spot. */
export async function setMyGlassesFit(fit: GlassesFit | null): Promise<void> {
  const res = await fetch('/api/me/glasses-fit', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fit }),
  });
  if (!res.ok) throw new Error(`PUT /api/me/glasses-fit ${res.status}`);
}

/** His face. Square, shrunk in the browser, replacing whatever was there. */
export async function setMyFace(blob: Blob): Promise<void> {
  const res = await fetch('/api/me/face', {
    method: 'PUT',
    headers: { 'Content-Type': blob.type || 'image/jpeg' },
    body: blob,
  });
  if (!res.ok) throw new Error(`PUT /api/me/face ${res.status}`);
}

export async function clearMyFace(): Promise<void> {
  const res = await fetch('/api/me/face', { method: 'DELETE' });
  if (!res.ok) throw new Error(`DELETE /api/me/face ${res.status}`);
}

/**
 * Where a dad's face lives, or null for a dad who has not set one.
 *
 * The version is in the URL rather than in a header, which is what lets the
 * picture be cached for a year: a new face is a new `v` and therefore a new
 * URL, so nothing is ever revalidated and nothing is ever stale.
 */
export function faceUrl(memberId: string, version: number | undefined): string | null {
  return version === undefined ? null : `/api/face?member=${memberId}&v=${version}`;
}

/**
 * Take a picture off the shelf, or put it back on it.
 *
 * Any dad, on anybody's picture — the room's rule, not this client's. The
 * answer everyone else sees comes back over the socket as a `kept` frame, so
 * nothing here has to tell the conversation about it.
 */
export async function keepMedia(id: string, on: boolean): Promise<'ok' | 'full' | 'failed'> {
  try {
    const res = await fetch('/api/media/keep', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, on }),
    });
    if (res.ok) return 'ok';
    return res.status === 409 ? 'full' : 'failed';
  } catch {
    // The wifi-to-LTE hop this whole app is built around. A keep that never
    // left is a keep that did not happen, and the man has to be told.
    return 'failed';
  }
}

export type { EventAnswer, EventInput, EventsState, GroupEvent } from '../shared/events';

/** Every write answers with the whole list, so the screen settles on what the
 * server has rather than on what it hoped. A refusal throws the server's word
 * for why. */
async function eventsCall(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<EventsState> {
  const res = await fetch(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(error ?? 'failed');
  }
  return (await res.json()) as EventsState;
}

export async function fetchEvents(): Promise<EventsState> {
  const res = await fetch('/api/events');
  if (!res.ok) throw new Error(`GET /api/events ${res.status}`);
  return (await res.json()) as EventsState;
}

export const addEvent = (input: EventInput) => eventsCall('POST', '/api/events', input);

export const editEvent = (id: string, input: EventInput) =>
  eventsCall('PUT', '/api/events', { id, ...input });

export const cancelEvent = (id: string) =>
  eventsCall('DELETE', `/api/events?id=${encodeURIComponent(id)}`);

export const answerEvent = (id: string, answer: Answer) =>
  eventsCall('PUT', '/api/events/rsvp', { id, answer });

/** What is in force for this dad: a daily window and/or a pause. */
export interface QuietState {
  from: string | null;
  to: string | null;
  tz: string | null;
  snoozedUntil: number | null;
}

/** A change names only what it changes. */
export type QuietPatch = {
  window?: { from: string; to: string; tz: string } | null;
  snooze?: '1h' | '8h' | '24h' | null;
};

export async function fetchQuiet(): Promise<QuietState> {
  const res = await fetch('/api/quiet');
  if (!res.ok) throw new Error(`GET /api/quiet ${res.status}`);
  return (await res.json()) as QuietState;
}

export async function saveQuiet(patch: QuietPatch): Promise<QuietState> {
  const res = await fetch('/api/quiet', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`PUT /api/quiet ${res.status}`);
  return (await res.json()) as QuietState;
}
