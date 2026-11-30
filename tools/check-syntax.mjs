// Syntax-checks every tracked .js / .mjs file with `node --check`.
// Catches the class of bug where one bad quote stops a whole page's script
// from running (it happened to home.html once). Run: npm run check
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '*.js', '*.mjs'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !f.startsWith('node_modules/') && existsSync(f)); // skip files deleted but not yet committed

const failures = [];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) failures.push(`${file}\n${result.stderr.trim()}`);
}

if (failures.length) {
  process.stderr.write(`Syntax errors in ${failures.length} file(s):\n\n${failures.join('\n\n')}\n`);
  process.exit(1);
}
process.stdout.write(`Syntax OK (${files.length} files)\n`);
