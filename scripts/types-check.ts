import { existsSync, readFileSync } from 'node:fs';
import { run } from './run';

/**
 * Fails when worker-configuration.d.ts is not what the installed wrangler
 * generates from wrangler.toml.
 *
 *   npm run types:check
 *
 * CI asks git the same question, which is right for a clean checkout. Here the
 * file may be freshly regenerated and not committed yet, so it is compared
 * with itself, before and after. Line endings do not count: the generator
 * writes LF, and a CRLF checkout is not stale.
 */
const FILE = 'worker-configuration.d.ts';

const read = () => (existsSync(FILE) ? readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n') : '');

const before = read();
run('npm', ['run', 'types'], 'inherit');

if (read() !== before) {
  console.error(`\n${FILE} was stale. It has been regenerated: commit it with your change.`);
  process.exit(1);
}
console.log(`${FILE} is up to date.`);
