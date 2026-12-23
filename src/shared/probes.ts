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
] as const;

const EXTENSIONS = new Set<string>(PROBE_EXTENSIONS);

export function isProbe(pathname: string): boolean {
  const path = pathname.toLowerCase();
  // The app's own routes are never a probe, whatever a future one is called.
  if (path.startsWith('/api/') || path === '/ws' || path.startsWith('/ws/')) return false;
  if (path.startsWith('/i/')) return false;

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
