import { exports as workerExports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { isProbe } from '../src/shared/probes';

const worker = workerExports.default;

// File names only: a lazy glob lists without loading (the way sql-audit and
// manifest.test read files in the worker pool; import.meta.glob takes literals).
type Glob = { glob: (p: string[], o?: object) => Record<string, unknown> };
const shipped = Object.keys(
  (import.meta as unknown as Glob).glob(['../public/**/*', '../dist/**/*', '../index.html']),
).map((key) => key.replace(/^\.\.\/(public|dist)/, '').replace(/^\.\.\//, '/'));

const toml = Object.values(
  (import.meta as unknown as Glob).glob(['../wrangler.toml'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)[0] as string;

/**
 * The asset router's own reading of a rule (workers-shared rules-engine.ts, as
 * bundled in miniflare): `*` is `.*`, the rest literal, anchored both ends, a
 * `!` rule winning over the others.
 */
function runsWorkerFirst(pathname: string): boolean {
  const block = toml.match(/^run_worker_first\s*=\s*\[([\s\S]*?)\]/m);
  const rules = [...(block?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  const hit = (rule: string) =>
    new RegExp(
      '^' +
        rule
          .split('*')
          .map((part) => part.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'))
          .join('.*') +
        '$',
    ).test(pathname);
  if (rules.filter((r) => r.startsWith('!')).some((r) => hit(r.slice(1)))) return false;
  return rules.filter((r) => !r.startsWith('!')).some(hit);
}

// From real visitors' logs (2026-12), and the shapes they stand for.
const PROBES = [
  '/actuator/configprops',
  '/config/application.yml',
  '/compose.yml',
  '/compose.yaml',
  '/docker-compose.production.yml',
  '/index.php.save',
  '/build.sh',
  '/bitbucket-pipelines.yml',
  '/index.php',
  '/xmlrpc.php',
  '/admin/info.php5',
  '/shell.php7',
  '/x.phpa',
  '/x.phtml',
  '/default.asp',
  '/login.aspx',
  '/console.jsp',
  '/test.cgi',
  '/.env',
  '/prod.env',
  '/api.old/.env',
  '/.git/config',
  '/.git/HEAD',
  '/.aws/credentials',
  '/backend/.env',
  '/dump.sql',
  '/backup.bak',
  '/index.html.old',
  '/.index.php.swp',
  '/php.ini',
  '/nginx.conf',
  '/web.config',
  '/application.properties',
  '/config/application.properties',
  '/wp-admin/install.php',
  '/wp-content/plugins/x/readme.txt',
  '/wp-includes/wlwmanifest.xml',
  '/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php',
  '/node_modules/.bin/x',
  '/cgi-bin/luci',
  '/config/x',
  '/graphql',
  '/graphql/',
  '/server-status',
  '/server-info',
  '/debug/vars',
  '/debug/pprof/',
];

const NOT_PROBES = [
  '/',
  '/i/abc_DEF-123',
  '/api/health',
  '/api/night.ics',
  '/api/events/abc.ics',
  '/api/me',
  '/ws',
  '/ws/x',
  '/sw.js',
  '/manifest.webmanifest',
  '/version.json',
  '/og.png',
  '/og-fr.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/favicon.ico',
  '/robots.txt',
  '/index.html',
  '/assets/index-DxY3a_9z.js',
  '/assets/index-DxY3a_9z.css',
  '/fonts/bricolage-grotesque-700.woff2',
  '/.well-known/security.txt',
  '/.well-known/assetlinks.json',
  '/configure',
  '/vendors',
  '/properties',
  '/graphqlish',
  '/server-statuses',
  '/debugger',
];

describe('a scanner’s probe', () => {
  it.each(PROBES)('%s is one', (path) => {
    expect(isProbe(path)).toBe(true);
  });

  it.each(NOT_PROBES)('%s is not', (path) => {
    expect(isProbe(path)).toBe(false);
  });

  it('is never a file the app ships', () => {
    expect(shipped.length).toBeGreaterThan(5);
    expect(shipped.filter(isProbe)).toEqual([]);
  });

  // Without its rule in run_worker_first the assets binding answers first with
  // the shell, and isProbe never runs. This keeps the two lists in step.
  it.each(PROBES.filter((p) => p === p.toLowerCase()))('%s reaches the Worker', (path) => {
    expect(runsWorkerFirst(path)).toBe(true);
  });

  it('leaves the shipped files and /.well-known/ to the assets', () => {
    for (const path of [...shipped, '/', '/.well-known/security.txt']) {
      expect(runsWorkerFirst(path), path).toBe(false);
    }
  });
});

describe('the Worker’s answer to a probe', () => {
  it.each([
    '/compose.yml',
    '/index.php.save',
    '/.env',
    '/wp-admin/',
    '/application.properties',
    '/graphql',
    '/debug/vars',
  ])('%s is a plain 404', async (path) => {
    const res = await worker.fetch(new Request(`https://dads.test${path}`));
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.text()).toBe('Not found');
  });

  it('still lets an invite link through', async () => {
    const res = await worker.fetch(new Request('https://dads.test/i/whatever'));
    expect(await res.text()).not.toBe('Not found');
  });
});
