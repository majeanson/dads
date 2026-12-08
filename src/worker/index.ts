import type { Env } from './env';
import { IDENTITY_HEADERS } from './RoomDO';
import { currentSession, join, leave, me } from './routes/auth';
import { getBoard, putCheckIn, putCommitment, putCommitmentOutcome } from './routes/board';
import { getNightIcs } from './routes/calendar';
import { forget } from './routes/ops';
import { described, postOops, recordOops } from './oops';
import { getIce } from './routes/ice';
import { createInvite } from './routes/invite';
import { invitePage } from './routes/preview';
import { isProbe } from '../shared/probes';
import { getTodo } from './routes/todo';
import { getMedia, keepMediaRoute, listMedia, uploadMedia } from './routes/media';
import {
  deleteFace,
  getFace,
  putColour,
  putFace,
  putGlasses,
  putGlassesFit,
  putName,
} from './routes/me';
import {
  deleteEvent,
  getEventIcs,
  getEvents,
  postEvent,
  putEvent,
  putEventRsvp,
} from './routes/events';
import { setNight } from './routes/night';
import { getPoll, pickDay, putVote } from './routes/poll';
import { getPresence } from './routes/presence';
import { approvePair, claimLink, createLink, pollPair, startPair } from './routes/link';
import { getProfile } from './routes/profile';
import { getPushKey, subscribePush, unsubscribePush } from './routes/push';
import { addNightItem, getRsvps, putRsvp, removeNightItem } from './routes/rsvp';
import { postRoom } from './routes/create';
import { listMine, switchRoom } from './routes/mine';
import { postDelete, postLeave, postRemove, putOwner, putRooms, putWord } from './routes/rooms';
import { getExport } from './routes/export';
import { getQuiet, putQuiet } from './routes/quiet';
import { deletePick, getPicks, putPick } from './routes/picks';
import { search } from './routes/search';
import { getUnfurl, getUnfurlImage } from './routes/unfurl';
import { getTable, postNewTable } from './routes/table';
import {
  addPrompt,
  getPromptAnswers,
  getTodaysPrompt,
  listPrompts,
  postAnotherPrompt,
  postChoosePrompt,
} from './routes/prompts';

export { RoomDO } from './RoomDO';

/**
 * Worker entry. Routes split three ways:
 *   /api/*  — JSON endpoints backed by D1
 *   /ws/*   — websocket upgrade, forwarded to the group's RoomDO
 *   *       — static assets / SPA shell (handled by the [assets] binding,
 *             which only sees the request because run_worker_first excludes it)
 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      // Anything a route did not see coming. The dad gets the same bare 500
      // the runtime would have given him; the difference is that it is
      // written down where somebody will read it.
      const url = new URL(request.url);
      ctx.waitUntil(
        recordOops(env, {
          side: 'worker',
          what: `${request.method} ${url.pathname}`,
          ...described(err),
          agent: request.headers.get('User-Agent'),
        }),
      );
      return url.pathname.startsWith('/api/')
        ? Response.json({ error: 'internal' }, { status: 500 })
        : new Response('internal error', { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);

  // A scanner after /.env or /wp-admin/ gets a plain 404, not the shell's 200
  // (which says "something is here"). _headers does not reach a Worker
  // response, so its headers are set here.
  if (isProbe(url.pathname)) {
    return new Response('Not found', {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  if (crossOrigin(request, url, isProduction(env))) {
    return new Response('forbidden', { status: 403 });
  }

  if (url.pathname.startsWith('/api/')) {
    return handleApi(request, env, url);
  }

  if (url.pathname === '/ws' || url.pathname.startsWith('/ws/')) {
    return handleWs(request, env, url, ctx);
  }

  // An invite link: the same page, with a preview a chat app can unfurl.
  if (request.method === 'GET' && /^\/i\/[A-Za-z0-9_-]+$/.test(url.pathname)) {
    return invitePage(request, env, url, isProduction(env));
  }

  // Headers for these come from public/_headers: the assets binding answers
  // before this Worker runs, so they cannot be set here.
  return env.ASSETS.fetch(request);
}

/**
 * Production is declared by a var in wrangler.toml, never inferred from the
 * hostname: a preview deployment on workers.dev is not production, and the
 * difference decides whether a missing SESSION_SECRET is fatal and whether the
 * identity cookie is marked Secure.
 */
function isProduction(env: Env): boolean {
  return env.ENVIRONMENT === 'production';
}

/**
 * A write, or the socket, asked for by another site's page. SameSite=Lax
 * keeps the cookie from other SITES, but every *.marcportal.com is the same
 * site, so a script loose on a sibling (jaffre, say) would otherwise ride a
 * dad's cookie into the room. Compared with the request's own origin, so
 * workers.dev keeps working, and anything on localhost outside production:
 * `dev:web` is a page on Vite's port proxied to wrangler's. No Origin at all
 * is not a browser page — a script, a test's request context — and has no
 * dad's cookie to borrow.
 */
function crossOrigin(request: Request, url: URL, production: boolean): boolean {
  const origin = request.headers.get('Origin');
  if (origin === null || origin === url.origin) return false;
  if (!production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return false;
  const socket = url.pathname === '/ws' || url.pathname.startsWith('/ws/');
  const write = request.method !== 'GET' && request.method !== 'HEAD';
  return socket || (write && url.pathname.startsWith('/api/'));
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const prod = isProduction(env);
  const route = `${request.method} ${url.pathname}`;

  switch (route) {
    // Liveness AND readiness: a Worker that boots but cannot reach D1 is not
    // healthy in any sense that matters, and finding that out from a deploy
    // check beats finding it out from a dad who cannot join.
    case 'GET /api/health': {
      try {
        await env.DB.prepare('SELECT 1').first();
      } catch (err) {
        console.error('health: D1 unreachable', err);
        return Response.json({ ok: false, db: false }, { status: 503 });
      }
      return Response.json({ ok: true, db: true });
    }

    case 'POST /api/join':
      return join(request, env, prod);

    case 'GET /api/me':
      return me(request, env, prod);

    case 'PUT /api/me/name':
      return putName(request, env, prod);

    case 'PUT /api/me/glasses':
      return putGlasses(request, env, prod);

    case 'PUT /api/me/colour':
      return putColour(request, env, prod);

    case 'PUT /api/me/glasses-fit':
      return putGlassesFit(request, env, prod);

    case 'PUT /api/me/face':
      return putFace(request, env, prod);

    case 'DELETE /api/me/face':
      return deleteFace(request, env, prod);

    case 'GET /api/face':
      return getFace(request, env, url, prod);

    case 'POST /api/leave':
      return leave(prod);

    case 'POST /api/oops':
      return postOops(request, env, prod);

    case 'POST /api/ops/forget':
      return forget(request, env);

    case 'POST /api/link':
      return createLink(request, env, prod);

    case 'POST /api/link/claim':
      return claimLink(request, env, prod);
    case 'POST /api/pair':
      return startPair(request, env, prod);
    case 'POST /api/pair/approve':
      return approvePair(request, env, prod);
    case 'POST /api/pair/poll':
      return pollPair(request, env, prod);

    case 'POST /api/invite':
      return createInvite(request, env, prod);

    case 'POST /api/rooms/new':
      return postRoom(request, env, prod);

    case 'POST /api/rooms/mine':
      return listMine(request, env, prod);

    case 'POST /api/rooms/switch':
      return switchRoom(request, env, prod);

    case 'PUT /api/rooms':
      return putRooms(request, env, prod);

    case 'PUT /api/rooms/word':
      return putWord(request, env, prod);

    case 'PUT /api/rooms/owner':
      return putOwner(request, env, prod);

    case 'POST /api/rooms/remove':
      return postRemove(request, env, prod);

    case 'POST /api/rooms/delete':
      return postDelete(request, env, prod);

    case 'POST /api/rooms/leave':
      return postLeave(request, env, prod);

    case 'PUT /api/night':
      return setNight(request, env, prod);

    case 'GET /api/night':
      return getRsvps(request, env, prod);

    case 'PUT /api/rsvp':
      return putRsvp(request, env, prod);

    case 'POST /api/night-item':
      return addNightItem(request, env, prod);

    case 'DELETE /api/night-item':
      return removeNightItem(request, env, url, prod);

    case 'GET /api/poll':
      return getPoll(request, env, prod);

    case 'PUT /api/poll':
      return putVote(request, env, prod);

    case 'POST /api/poll/pick':
      return pickDay(request, env, prod);

    case 'GET /api/night.ics':
      return getNightIcs(request, env, prod);

    case 'GET /api/events':
      return getEvents(request, env, prod);

    case 'POST /api/events':
      return postEvent(request, env, prod);

    case 'PUT /api/events':
      return putEvent(request, env, prod);

    case 'DELETE /api/events':
      return deleteEvent(request, env, url, prod);

    case 'PUT /api/events/rsvp':
      return putEventRsvp(request, env, prod);

    case 'GET /api/event.ics':
      return getEventIcs(request, env, url, prod);

    case 'GET /api/profile':
      return getProfile(request, env, url, prod);

    case 'GET /api/presence':
      return getPresence(request, env, prod);

    case 'GET /api/quiet':
      return getQuiet(request, env, prod);

    case 'PUT /api/quiet':
      return putQuiet(request, env, prod);

    case 'GET /api/export':
      return getExport(request, env, prod);

    case 'GET /api/picks':
      return getPicks(request, env, url, prod);

    case 'PUT /api/picks':
      return putPick(request, env, prod);

    case 'DELETE /api/picks':
      return deletePick(request, env, url, prod);

    case 'GET /api/search':
      return search(request, env, url, prod);

    case 'GET /api/unfurl':
      return getUnfurl(request, env, url, prod);

    case 'GET /api/unfurl/image':
      return getUnfurlImage(request, env, url, prod);

    case 'GET /api/push':
      return getPushKey(request, env, url, prod);

    case 'POST /api/push':
      return subscribePush(request, env, prod);

    case 'DELETE /api/push':
      return unsubscribePush(request, env, prod);

    case 'GET /api/board':
      return getBoard(request, env, prod);

    case 'PUT /api/check-in':
      return putCheckIn(request, env, prod);

    case 'PUT /api/commitment':
      return putCommitment(request, env, prod);

    case 'PUT /api/commitment-outcome':
      return putCommitmentOutcome(request, env, prod);

    case 'POST /api/media':
      return uploadMedia(request, env, prod);

    case 'GET /api/media':
      return getMedia(request, env, url, prod);

    case 'PUT /api/media/keep':
      return keepMediaRoute(request, env, prod);

    case 'GET /api/media-list':
      return listMedia(request, env, prod);

    case 'GET /api/todo':
      return getTodo(request, env, prod);

    case 'GET /api/ice':
      return getIce(request, env, prod);

    case 'GET /api/table':
      return getTable(request, env, prod);

    case 'POST /api/table/new':
      return postNewTable(request, env, prod);

    case 'GET /api/prompt':
      return getTodaysPrompt(request, env, prod);

    case 'GET /api/prompts':
      return listPrompts(request, env, prod);

    case 'POST /api/prompts':
      return addPrompt(request, env, prod);

    case 'POST /api/prompt/another':
      return postAnotherPrompt(request, env, prod);
    case 'POST /api/prompt/choose':
      return postChoosePrompt(request, env, prod);

    case 'GET /api/prompt-answers':
      return getPromptAnswers(request, env, url, prod);
  }

  return Response.json({ error: 'not_found' }, { status: 404 });
}

/**
 * /ws — the cookie decides the room, not the URL. A dad cannot pick a group
 * he is not a member of by editing an address, and there is nothing in the
 * address to get wrong.
 */
async function handleWs(
  request: Request,
  env: Env,
  url: URL,
  ctx: ExecutionContext,
): Promise<Response> {
  if (url.pathname !== '/ws') return new Response('not found', { status: 404 });
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('expected websocket', { status: 426 });
  }

  const session = await currentSession(request, env, isProduction(env));
  if (!session) return new Response('unauthorized', { status: 401 });

  ctx.waitUntil(
    env.DB.prepare('UPDATE members SET last_seen = ? WHERE id = ?')
      .bind(Date.now(), session.member.id)
      .run(),
  );

  // Identity travels as headers the DO trusts, because only this Worker can
  // reach it. The cookie itself is stripped: the DO has no use for it.
  const headers = new Headers(request.headers);
  headers.delete('Cookie');
  // Whatever the client sent under these names goes first: two of them are
  // only set when the session has one, and the DO believes what it is told.
  for (const name of Object.values(IDENTITY_HEADERS)) headers.delete(name);
  headers.set(IDENTITY_HEADERS.groupId, session.group.id);
  headers.set(IDENTITY_HEADERS.memberId, session.member.id);
  headers.set(IDENTITY_HEADERS.name, session.member.displayName);
  if (session.member.avatarAt !== null) {
    headers.set(IDENTITY_HEADERS.face, String(session.member.avatarAt));
  }
  if (session.group.dadNight) {
    headers.set(IDENTITY_HEADERS.night, JSON.stringify(session.group.dadNight));
  }

  // Keyed on the group id, not the slug: renaming a group must not move its
  // room.
  const stub = env.ROOM.get(env.ROOM.idFromName(session.group.id));
  return stub.fetch(new Request(request, { headers }));
}
