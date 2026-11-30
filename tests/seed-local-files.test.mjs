// The Docker files for a local run: every path they name exists, and the compose file has the shape
// the seed and the agents rely on. `docker compose up` itself is not run here (no Docker daemon in CI).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const Read = (pRel) => fs.readFile(new URL(pRel, ROOT), 'utf8');
const Exists = async (pRel) => fs.access(new URL(pRel, ROOT)).then(() => true, () => false);

test('Dockerfile: every COPY source exists, it installs production deps only and runs the server', async () => {
    const tmpText = await Read('Dockerfile');
    assert.match(tmpText, /^FROM node:22-slim$/m);
    assert.match(tmpText, /npm ci --omit=dev/);
    assert.match(tmpText, /CMD \["node", "Web\/backend\/server\.js"\]/);
    assert.match(tmpText, /EXPOSE 8000/);
    const tmpCopies = [...tmpText.matchAll(/^COPY (\S+(?: \S+)*?) (\S+)$/gm)].map((m) => m[1].split(' '));
    assert.ok(tmpCopies.length >= 5);
    for (const tmpSources of tmpCopies)
    {
        for (const tmpSrc of tmpSources) assert.ok(await Exists(tmpSrc), `COPY source ${tmpSrc} exists`);
    }
});

test('.dockerignore keeps secrets and tests out, but not what the image copies', async () => {
    const tmpLines = (await Read('.dockerignore')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    for (const tmpMust of ['.env', 'node_modules', 'mcp', 'tests', '.git']) assert.ok(tmpLines.includes(tmpMust), tmpMust);
    const tmpCopied = [...(await Read('Dockerfile')).matchAll(/^COPY (\S+) /gm)].map((m) => m[1].replace(/^\.\//, ''));
    for (const tmpPath of tmpCopied)
    {
        const tmpTop = tmpPath.split('/')[0];
        assert.ok(!tmpLines.includes(tmpTop), `${tmpPath} is not ignored`);
    }
});

test('compose: the pieces the seed and the agents depend on are wired as designed', async () => {
    const tmpText = await Read('docker-compose.yml');
    assert.ok(!/\t/.test(tmpText), 'no tab characters (invalid YAML indentation)');
    // services
    for (const tmpName of ['db', 'app', 'seed', 'agent-metrics', 'agent-history', 'agent-services'])
    {
        assert.match(tmpText, new RegExp(`^  ${tmpName}:`, 'm'), `service ${tmpName}`);
    }
    // the schema loads on first start, and the file exists
    assert.match(tmpText, /\.\/Web\/backend\/db\/schema\.sql:\/docker-entrypoint-initdb\.d\/01-schema\.sql/);
    assert.ok(await Exists('Web/backend/db/schema.sql'));
    // health-gated start order
    assert.match(tmpText, /image: mysql:8/);
    assert.match(tmpText, /db:\n\s+condition: service_healthy/);
    assert.match(tmpText, /app:\n\s+condition: service_healthy/);
    assert.match(tmpText, /seed:\n\s+condition: service_completed_successfully/);
    // the agents share the app's network, which is how http://localhost:8000 reaches HiBeam
    assert.match(tmpText, /network_mode: "service:app"/);
    assert.match(tmpText, /http:\/\/localhost:8000\/api\/ingest\//);
    assert.match(tmpText, /AGENT_MODE: demo/);
    for (const tmpSet of ['metrics', 'history', 'services']) assert.match(tmpText, new RegExp(`DATASET: ${tmpSet}`));
    // the demo button
    assert.match(tmpText, /DEMO_SEED_USER: showcase/);
    assert.match(tmpText, /SEED_USERNAME: showcase/);
    // the app is published on loopback only, the database not at all
    assert.match(tmpText, /"127\.0\.0\.1:\$\{HIBEAM_PORT:-8000\}:8000"/);
    const tmpDb = tmpText.slice(tmpText.indexOf('\n  db:'), tmpText.indexOf('\n  app:'));
    assert.ok(!/ports:/.test(tmpDb));
    // no source key in the file: it is generated into a volume
    assert.ok(!/SOURCE_KEY_SECRET:\s*\S/.test(tmpText), 'no literal SOURCE_KEY_SECRET value');
    assert.match(tmpText, /head -c 32 \/dev\/urandom \| base64/);
    // every file the commands run exists
    assert.ok(await Exists('tools/seed-local.mjs'));
    assert.ok(await Exists('APP1/agent/agent.mjs'));
    assert.ok(await Exists('APP2/John_Doe_finance.xlsx'));
});

test('compose: every volume that is mounted is declared, and the agents only read the push volume', async () => {
    const tmpText = await Read('docker-compose.yml');
    const tmpDeclared = tmpText.slice(tmpText.lastIndexOf('\nvolumes:')).split('\n').slice(2).map((l) => l.trim().replace(/:$/, '')).filter(Boolean);
    const tmpMounted = new Set([...tmpText.matchAll(/^\s+- ([a-z][\w-]*):\/[^\n]*$/gm)].map((m) => m[1]));
    assert.ok(tmpMounted.size >= 4);
    for (const tmpName of tmpMounted) assert.ok(tmpDeclared.includes(tmpName), `volume ${tmpName} declared`);
    assert.match(tmpText, /seed-push:\/seed-push:ro/);
    const tmpAgents = tmpText.slice(tmpText.indexOf('\n  agent-metrics:'), tmpText.lastIndexOf('\nvolumes:'));
    assert.ok(!/seed-private/.test(tmpAgents), 'agents never see the seed-only volume');
});

test('the seed and agent defaults agree: dataset names match what the agent accepts', async () => {
    const { PUSH_DATASETS } = await import('../APP1/agent/push.mjs');
    const { PUSH_DATASETS: tmpSeeded } = await import('../tools/seed-local.mjs');
    assert.deepEqual([...tmpSeeded], [...PUSH_DATASETS]);
});
