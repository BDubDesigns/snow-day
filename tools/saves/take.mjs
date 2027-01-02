// Plays Career through by its own rules and keeps what this version of the game saves, for tests/saves.test.ts to open in
// every version after it: npm run saves
// It only ever adds a file, named for the day and the commit. Never change or delete one that's there: somebody may have a
// save just like it.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = await createServer({
  root,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
});
const { saves } = await server.ssrLoadModule('/tools/saves/play.ts');
await server.close();

const git = ['log', '-1', '--format=%cs-%h', '--abbrev=7'];
const commit = execFileSync('git', git, { cwd: root, encoding: 'utf8' }).trim();
const name = (n) => `${root}tests/saves/${commit}${n > 1 ? `-${n}` : ''}.json`;
let n = 1;
while (existsSync(name(n))) n++;
writeFileSync(name(n), `${JSON.stringify(saves, null, 2)}\n`);
console.log(`Kept ${saves.length} saves in ${name(n).slice(root.length)}`);
