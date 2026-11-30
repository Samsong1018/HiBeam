#!/usr/bin/env node
// Mutation experiment: what do the property tests catch that the example tests don't?
//
//   node tools/mutation-experiment.mjs [--root <repo>] [--mutants <file.json>] [--only <text>]
//
// For each mutant { file, find, replace, note } it edits the file (find must match exactly once),
// runs two suites with `node --test`, then restores the file byte for byte:
//   property suite: tests/*-p<N>-*.test.mjs that reference the file
//   example suite:  the other tests/*.test.mjs that reference the file
// A suite "kills" a mutant when node --test exits non-zero. A test references a file when it imports
// or reads it by name, directly or through one helper module it imports (for example an arbitraries file).
// Tests that reach the file only through the server (route tests) are not counted.
// Prints a markdown table. Run it on a scratch copy, not on a repo other people are editing.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TIMEOUT_MS = 180000;

export const MUTANTS = [
  // ---- generator.js
  { file: 'Web/frontend/scripts/editor/generator.js', find: "if (orderedAxis && (IS_RATE(name) || IS_STOCK(name))) return 'last';", replace: "if (orderedAxis && (IS_RATE(name))) return 'last';", note: 'KPI on an ordered axis no longer takes the latest value for balances' },
  { file: 'Web/frontend/scripts/editor/generator.js', find: 'distinct >= 2 && distinct <= 12 &&', replace: 'distinct >= 2 && distinct < 12 &&', note: 'category cutoff off by one (12 values no longer a category)' },
  { file: 'Web/frontend/scripts/editor/generator.js', find: 'times.length >= 2 && times[0] > times[times.length - 1]', replace: 'times.length >= 2 && times[0] < times[times.length - 1]', note: 'newest-first detection flipped' },
  { file: 'Web/frontend/scripts/editor/generator.js', find: 'const width = i === k - 1 ? columns - x : base;', replace: 'const width = base;', note: 'last widget in a band no longer takes the remaining width' },
  { file: 'Web/frontend/scripts/editor/generator.js', find: "const CURRENCY_SYMBOLS = '$€£¥₹';", replace: "const CURRENCY_SYMBOLS = '$€£¥';", note: 'rupee sign no longer recognised as currency' },
  // ---- table-format.js
  { file: 'Web/frontend/scripts/editor/table-format.js', find: 'const abs = Math.abs(n);', replace: 'const abs = n;', note: 'dropped Math.abs, sign printed twice or lost' },
  { file: 'Web/frontend/scripts/editor/table-format.js', find: "const sign = n < 0 && !roundsToZero ? '-' : '';", replace: "const sign = n < 0 ? '-' : '';", note: 'rounds-to-zero value keeps its minus sign' },
  { file: 'Web/frontend/scripts/editor/table-format.js', find: 'percent: 1, fixed: 2', replace: 'percent: 2, fixed: 2', note: 'percent default decimals 1 changed to 2' },
  { file: 'Web/frontend/scripts/editor/table-format.js', find: 'entry.decimals <= MAX_DECIMALS', replace: 'entry.decimals < MAX_DECIMALS', note: 'decimals upper bound off by one (6 rejected)' },
  { file: 'Web/frontend/scripts/editor/table-format.js', find: "const grouped = format.kind !== 'fixed';", replace: 'const grouped = true;', note: 'fixed format gets thousands separators' },
  // ---- validators.js
  { file: 'Web/backend/lib/validators.js', find: 'const MIN_NEW_PASSWORD_BYTES = 10;', replace: 'const MIN_NEW_PASSWORD_BYTES = 8;', note: 'new password minimum 10 changed to 8' },
  { file: 'Web/backend/lib/validators.js', find: 'const n = bytes(v);\n  if (n > MAX_PASSWORD_BYTES) return { error: `Password must be at most ${MAX_PASSWORD_BYTES} bytes` };\n  if (n < MIN_NEW', replace: 'const n = v.length;\n  if (n > MAX_PASSWORD_BYTES) return { error: `Password must be at most ${MAX_PASSWORD_BYTES} bytes` };\n  if (n < MIN_NEW', note: 'new password length counted in characters, not bytes' },
  { file: 'Web/backend/lib/validators.js', find: 'v >= 0 && v <= 86400', replace: 'v >= 0 && v < 86400', note: 'refreshRate upper bound off by one' },
  { file: 'Web/backend/lib/validators.js', find: 'if (r.value.newPassword === r.value.currentPassword) {', replace: 'if (false) {', note: 'change-password no longer rejects an unchanged password' },
  // ---- push ingest limits (validators.js validatePushBody)
  { file: 'Web/backend/lib/validators.js', find: 'if (rows.length > INGEST_MAX_ROWS)', replace: 'if (rows.length >= INGEST_MAX_ROWS)', note: 'push row limit off by one (exactly 100 rows rejected)' },
  { file: 'Web/backend/lib/validators.js', find: 'if (columns.size > INGEST_MAX_COLUMNS)', replace: 'if (columns.size >= INGEST_MAX_COLUMNS)', note: 'push column limit off by one (exactly 50 columns rejected)' },
  { file: 'Web/backend/lib/validators.js', find: 'if (name.length > INGEST_MAX_COLUMN_NAME) {', replace: 'if (name.length >= INGEST_MAX_COLUMN_NAME) {', note: 'push column name limit off by one' },
  { file: 'Web/backend/lib/validators.js', find: 'if (name === PUSH_RESERVED_COLUMN) return', replace: 'if (false) return', note: 'push body may use the reserved received_at column' },
  // ---- auth: lockout and passwords
  { file: 'Web/backend/lib/lockout.js', find: 'const MAX_FAILURES = 5;', replace: 'const MAX_FAILURES = 6;', note: 'lockout needs 6 failures, not 5' },
  { file: 'Web/backend/lib/lockout.js', find: 'if (fifth - failures[i].at < WINDOW_MS) {', replace: 'if (fifth - failures[i].at <= WINDOW_MS) {', note: 'failures exactly 15 minutes apart still count as one window' },
  { file: 'Web/backend/lib/lockout.js', find: 'if (unlockAt > now) {', replace: 'if (unlockAt >= now) {', note: 'lock lasts one more millisecond at the unlock instant' },
  { file: 'Web/backend/lib/lockout.js', find: 'retryAfterSeconds: Math.ceil((unlockAt - now) / 1000)', replace: 'retryAfterSeconds: Math.floor((unlockAt - now) / 1000)', note: 'retry-after rounds down (can report 0 while locked)' },
  { file: 'Web/backend/lib/passwords.js', find: 'if (bytes > MAX_BYTES) return', replace: 'if (bytes >= MAX_BYTES) return', note: 'password max 72 bytes off by one' },
  { file: 'Web/backend/lib/passwords.js', find: "return Buffer.byteLength(String(str), 'utf8');", replace: 'return String(str).length;', note: 'byteLength counts characters' },
  // ---- APP2 report
  { file: 'APP2/import/report.mjs', find: 'const tmpRounded = Math.round(Math.abs(pValue));', replace: 'const tmpRounded = Math.round(pValue);', note: 'Money drops Math.abs (negative amounts print with a bad sign)' },
  { file: 'APP2/import/report.mjs', find: '!IsSavings(pC.category) && pC.over > 0)', replace: '!IsSavings(pC.category) && pC.over >= 0)', note: 'a category exactly on budget counts as over budget' },
  { file: 'APP2/import/report.mjs', find: '.sort((pA, pB) => pB.over - pA.over || pA.index - pB.index);', replace: '.sort((pA, pB) => pA.over - pB.over || pA.index - pB.index);', note: 'over-budget list sorted smallest first' },
  { file: 'APP2/import/report.mjs', find: 'pD.apr > pBest.apr', replace: 'pD.apr >= pBest.apr', note: 'debt APR tie goes to the later debt' },
  { file: 'APP2/import/report.mjs', find: "const tmpN = Number(pValue.replace(/[,$%\\s]/g, ''));", replace: "const tmpN = Number(pValue.replace(/[,$\\s]/g, ''));", note: 'Num no longer strips a percent sign' },
];

function listTests(root) {
  const dir = path.join(root, 'tests');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.test.mjs')).sort();
}

function helpersOf(text, fromDir) {
  const out = [];
  const re = /from\s+['"](\.[^'"]+)['"]|require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(text))) {
    const p = path.resolve(fromDir, m[1] || m[2]);
    for (const cand of [p, `${p}.js`, `${p}.mjs`]) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile() && !cand.endsWith('.test.mjs')) out.push(cand);
    }
  }
  return out;
}

export function testsReferencing(root, file) {
  const base = path.basename(file).replace(/\.(m?js)$/, '');
  const nameRe = new RegExp(`[/'"]${base}(\\.(m?js))?['"]`);
  const LOADS = /\b(import|from|require|readFileSync|readFile|join|resolve|pathToFileURL)\b/;
  // a line that names the file and loads or reads something, so a mention in a comment or string doesn't count
  const re = { test: (text) => text.split('\n').some((line) => nameRe.test(line) && LOADS.test(line)) };
  const testsDir = path.join(root, 'tests');
  const hits = [];
  for (const t of listTests(root)) {
    const text = fs.readFileSync(path.join(testsDir, t), 'utf8');
    const own = re.test(text);
    // one helper level: tests/x-arbitraries.mjs that itself imports the file
    const viaHelper = !own && helpersOf(text, testsDir).some((h) => re.test(fs.readFileSync(h, 'utf8')));
    if (own || viaHelper) hits.push(t);
  }
  const isProperty = (t) => /-p\d+-.*\.test\.mjs$/.test(t);
  return { property: hits.filter(isProperty), example: hits.filter((t) => !isProperty(t)) };
}

function runSuite(root, tests) {
  if (!tests.length) return { status: 'none' };
  const r = spawnSync(process.execPath, ['--test', ...tests.map((t) => path.join('tests', t))], {
    cwd: root, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error && r.error.code === 'ETIMEDOUT') return { status: 'killed', timeout: true };
  return { status: r.status === 0 ? 'survived' : 'killed' };
}

function countOccurrences(text, needle) {
  let n = 0;
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) n += 1;
  return n;
}

function parseArgs(argv) {
  const opts = { root: path.resolve(HERE, '..') };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root') opts.root = path.resolve(argv[++i]);
    else if (argv[i] === '--mutants') opts.mutants = argv[++i];
    else if (argv[i] === '--only') opts.only = argv[++i];
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  return opts;
}

export function runExperiment(root, mutants, log = () => {}) {
  const baseline = new Map();
  const rows = [];
  for (const m of mutants) {
    const abs = path.join(root, m.file);
    const original = fs.readFileSync(abs);
    const text = original.toString('utf8');
    const row = { ...m, property: null, example: null, suites: null };
    const found = countOccurrences(text, m.find);
    if (found !== 1) {
      row.problem = `find matched ${found} times`;
      rows.push(row);
      continue;
    }
    row.suites = testsReferencing(root, m.file);
    if (!baseline.has(m.file)) {
      baseline.set(m.file, { property: runSuite(root, row.suites.property), example: runSuite(root, row.suites.example) });
    }
    const base = baseline.get(m.file);
    if (base.property.status === 'killed' || base.example.status === 'killed') {
      row.problem = 'baseline suite is red, mutant not run';
      rows.push(row);
      continue;
    }
    try {
      fs.writeFileSync(abs, text.replace(m.find, () => m.replace));
      row.property = runSuite(root, row.suites.property);
      row.example = runSuite(root, row.suites.example);
    } finally {
      fs.writeFileSync(abs, original);
    }
    if (!fs.readFileSync(abs).equals(original)) throw new Error(`${m.file} was not restored byte for byte. Stopping.`);
    log(`${m.file}: ${m.note}: property ${row.property.status}, example ${row.example.status}`);
    rows.push(row);
  }
  return rows;
}

const label = (s) => (s.status === 'none' ? 'no tests' : s.status === 'killed' ? `killed${s.timeout ? ' (timeout)' : ''}` : 'survived');
export function categoryOf(row) {
  const p = row.property.status === 'killed';
  const e = row.example.status === 'killed';
  return p && e ? 'both' : p ? 'property only' : e ? 'examples only' : 'neither';
}

export function toMarkdown(rows) {
  const lines = ['| # | File | Mutant | Property suite | Example suite |', '|---|---|---|---|---|'];
  rows.forEach((r, i) => {
    const file = r.file.split('/').slice(-2).join('/');
    if (r.problem) lines.push(`| ${i + 1} | ${file} | ${r.note} | n/a | ${r.problem} |`);
    else lines.push(`| ${i + 1} | ${file} | ${r.note} | ${label(r.property)} | ${label(r.example)} |`);
  });
  const ran = rows.filter((r) => !r.problem);
  const tally = { 'property only': 0, 'examples only': 0, both: 0, neither: 0 };
  ran.forEach((r) => { tally[categoryOf(r)] += 1; });
  lines.push('', `Mutants run: ${ran.length} of ${rows.length}`, '',
    '| Outcome | Count |', '|---|---|',
    `| Killed by property tests only | ${tally['property only']} |`,
    `| Killed by example tests only | ${tally['examples only']} |`,
    `| Killed by both | ${tally.both} |`,
    `| Killed by neither (survived) | ${tally.neither} |`);
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  let list = opts.mutants ? JSON.parse(fs.readFileSync(opts.mutants, 'utf8')) : MUTANTS;
  if (opts.only) list = list.filter((m) => `${m.file} ${m.note}`.includes(opts.only));
  const rows = runExperiment(opts.root, list, (s) => process.stderr.write(`${s}\n`));
  process.stdout.write(`${toMarkdown(rows)}\n`);
}
