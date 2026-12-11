// Removes installers of older versions from release/ before a new build.
// Files of the current package version stay, so the mac and win builds of one
// version (run one after the other) do not remove each other's output.
// Every published version is kept on GitHub Releases, so nothing is lost here.
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'release';
if (!existsSync(dir)) process.exit(0);

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
let removed = 0;
for (const f of readdirSync(dir)) {
  if (/^CubeCrashers-\d/.test(f) && !f.startsWith(`CubeCrashers-${version}-`)) {
    rmSync(join(dir, f), { force: true });
    removed++;
  }
}
if (removed) console.log(`clean-release: removed ${removed} file(s) of older versions from release/`);
