/**
 * Is this path a scanner looking for somebody else's server?
 *
 * Real logs (2026-12) showed /actuator/configprops, /config/application.yml,
 * /compose.yml, /index.php.save, /build.sh, /application.properties… The SPA
 * fallback answered every one with the app's shell and a 200, which tells a
 * scanner "something is here, keep digging". These get a plain 404 from the
 * Worker instead.
 *
 * Pure, so the test pool imports it. Every shape here also needs its pattern in
 * `run_worker_first` (wrangler.toml), or the assets binding answers first and
 * the Worker never sees the request; `test/probes.test.ts` holds the two
 * together. Nothing the app ships may match: the same test walks `public/`.
 */

/** Last-segment extensions no file of ours has. */
export const PROBE_EXTENSIONS = [
  'php',
  'php5',
  'php7',
  'phpa',
  'phtml',
  'asp',
  'aspx',
  'jsp',
  'cgi',
  'env',
  'yml',
  'yaml',
  'sh',
  'sql',
  'bak',
  'save',
  'old',
  'swp',
  'ini',
  'conf',
  'config',
  'properties',
] as const;

/** Whole trees that are other people's frameworks. */
export const PROBE_PREFIXES = [
  '/actuator/',
  '/wp-admin/',
  '/wp-content/',
  '/wp-includes/',
  '/vendor/',
  '/node_modules/',
  '/cgi-bin/',
  '/config/',
  // Go's expvar and pprof pages live under here.
  '/debug/',
] as const;

/**
 * Whole addresses, for server pages with no extension to know them by: a
 * GraphQL endpoint and Apache's status pages. With or without one trailing
 * slash.
 */
export const PROBE_PATHS = ['/graphql', '/server-status', '/server-info'] as const;

const EXTENSIONS = new Set<string>(PROBE_EXTENSIONS);
const PATHS = new Set<string>(PROBE_PATHS);

export function isProbe(pathname: string): boolean {
  const path = pathname.toLowerCase();
  // The app's own routes are never a probe, whatever a future one is called.
  if (path.startsWith('/api/') || path === '/ws' || path.startsWith('/ws/')) return false;
  if (path.startsWith('/i/')) return false;

  if (PATHS.has(path.endsWith('/') ? path.slice(0, -1) : path)) return true;
  if (PROBE_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;

  const segments = path.split('/');
  // A dotfile or dot-directory anywhere (/.env, /.git/config, /a/.aws/credentials),
  // except /.well-known/, which is a standard a real client may ask about.
  if (segments.some((s, i) => s.startsWith('.') && !(i === 1 && s === '.well-known'))) {
    return true;
  }

  const last = segments[segments.length - 1] ?? '';
  const dot = last.lastIndexOf('.');
  return dot > 0 && EXTENSIONS.has(last.slice(dot + 1));
}
