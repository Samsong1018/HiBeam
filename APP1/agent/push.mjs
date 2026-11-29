// ============================================================
// Push mode for the HiBeam Homelab Agent
// Instead of listening for HiBeam to fetch its readings (which needs a public
// address), the agent POSTs them out to a HiBeam "push" source on a timer.
// Only outbound HTTPS is used, so nothing has to be opened on this network.
//
//   node agent.mjs --push https://hibeam.example/api/ingest/src_abc \
//        [--dataset history|metrics|services] [--interval 60]
//
// The token is read from HIBEAM_PUSH_TOKEN and nowhere else: a command-line
// argument would show up in `ps` and in shell history.
//
// Pure functions plus one fetch call (injected), so tests need no network.
// ============================================================

export const PUSH_DATASETS = Object.freeze(['metrics', 'history', 'services']);
export const DEFAULT_DATASET = 'history';
export const DEFAULT_INTERVAL_SECONDS = 60;
// HiBeam accepts about 12 pushes a minute per source, so anything faster than 10s would be refused.
export const MIN_INTERVAL_SECONDS = 10;
export const PUSH_TIMEOUT_MS = 10000;
// HiBeam rejects (never truncates) a push of more rows than it can show a board: its INGEST_MAX_ROWS,
// which is the 100-row read cap. The agent is standalone, so this is a copy; tests/push-source-p2
// fails if the two drift apart.
export const MAX_PUSH_ROWS = 100;

export class PushConfigError extends Error
{
    constructor(pMessage)
    {
        super(pMessage);
        this.name = 'PushConfigError';
    }
}

// localhost, 127.x.x.x and ::1: the only hosts a token may be sent to without TLS.
function IsLoopbackHost(pHostname)
{
    const tmpHost = pHostname.replace(/^\[|\]$/g, '').toLowerCase();
    return tmpHost === 'localhost' || tmpHost === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(tmpHost);
}

// Reads "--name value" and "--name=value". Returns { value } or null when the flag is absent.
function ReadFlag(pArgv, pName)
{
    for (let tmpI = 0; tmpI < pArgv.length; tmpI += 1)
    {
        const tmpArg = pArgv[tmpI];
        if (tmpArg === pName)
        {
            const tmpNext = pArgv[tmpI + 1];
            if (tmpNext === undefined || tmpNext.startsWith('--')) throw new PushConfigError(`${pName} needs a value`);
            return { value: tmpNext };
        }
        if (tmpArg.startsWith(`${pName}=`)) return { value: tmpArg.slice(pName.length + 1) };
    }
    return null;
}

/*
  { enabled: false } when --push is absent. Otherwise
  { enabled: true, url, dataset, intervalSeconds, token }, or throws PushConfigError with a message
  that is safe to print (it never contains the token).
*/
export function ParsePushArgs(pArgv, pEnv)
{
    const tmpArgv = Array.isArray(pArgv) ? pArgv : [];
    const tmpEnv = pEnv || {};

    // Refuse the unsafe way to pass a token, instead of quietly ignoring it.
    if (tmpArgv.some((pArg) => pArg === '--token' || pArg.startsWith('--token=')))
    {
        throw new PushConfigError('Do not pass the token as an argument. Set HIBEAM_PUSH_TOKEN instead.');
    }

    const tmpPush = ReadFlag(tmpArgv, '--push');
    if (!tmpPush) return { enabled: false };

    let tmpUrl;
    try
    {
        tmpUrl = new URL(tmpPush.value);
    }
    catch (tmpErr)
    {
        throw new PushConfigError('--push needs a full URL, like https://hibeam.example/api/ingest/src_xxx');
    }
    if (tmpUrl.username || tmpUrl.password) throw new PushConfigError('The push URL must not contain a username or password.');
    if (tmpUrl.search || tmpUrl.hash) throw new PushConfigError('The push URL must not contain a query string. The token goes in HIBEAM_PUSH_TOKEN.');
    if (tmpUrl.protocol !== 'https:' && !(tmpUrl.protocol === 'http:' && IsLoopbackHost(tmpUrl.hostname)))
    {
        throw new PushConfigError('The push URL must use https:// (http:// is only allowed for localhost), so the token is never sent in clear text.');
    }

    const tmpToken = typeof tmpEnv.HIBEAM_PUSH_TOKEN === 'string' ? tmpEnv.HIBEAM_PUSH_TOKEN.trim() : '';
    if (!tmpToken) throw new PushConfigError('Set HIBEAM_PUSH_TOKEN to the token HiBeam showed when you made the push source.');

    const tmpDatasetFlag = ReadFlag(tmpArgv, '--dataset');
    const tmpDataset = tmpDatasetFlag ? tmpDatasetFlag.value : DEFAULT_DATASET;
    if (!PUSH_DATASETS.includes(tmpDataset))
    {
        throw new PushConfigError(`--dataset must be one of: ${PUSH_DATASETS.join(', ')}`);
    }

    const tmpIntervalFlag = ReadFlag(tmpArgv, '--interval');
    const tmpInterval = tmpIntervalFlag ? Number(tmpIntervalFlag.value) : DEFAULT_INTERVAL_SECONDS;
    if (!Number.isInteger(tmpInterval) || tmpInterval < MIN_INTERVAL_SECONDS || tmpInterval > 86400)
    {
        throw new PushConfigError(`--interval must be a whole number of seconds from ${MIN_INTERVAL_SECONDS} to 86400`);
    }

    return { enabled: true, url: tmpUrl.toString(), dataset: tmpDataset, intervalSeconds: tmpInterval, token: tmpToken };
}

// HiBeam takes flat rows of strings, numbers, booleans and null. Anything else becomes null, and a
// row set over the limit is cut here rather than being refused by the server.
export function ToPushRows(pRows)
{
    const tmpRows = Array.isArray(pRows) ? pRows : [];
    return tmpRows
        .filter((pRow) => pRow !== null && typeof pRow === 'object' && !Array.isArray(pRow))
        .slice(0, MAX_PUSH_ROWS)
        .map((pRow) => Object.fromEntries(Object.entries(pRow).map(([pKey, pValue]) =>
        {
            const tmpOk = pValue === null || typeof pValue === 'boolean' || typeof pValue === 'string'
                || (typeof pValue === 'number' && Number.isFinite(pValue));
            return [pKey, tmpOk ? pValue : null];
        })));
}

export function BuildPushBody(pRows)
{
    return JSON.stringify({ rows: ToPushRows(pRows) });
}

/*
  One POST. Never throws and never retries: { ok: true } or { ok: false, reason }. The reason is
  short and has no token in it, so it is safe to log. pFetch is injected (default: global fetch).
*/
export async function PushOnce(pConfig, pRows, pFetch)
{
    const tmpFetch = pFetch || globalThis.fetch;
    try
    {
        const tmpRes = await tmpFetch(pConfig.url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${pConfig.token}`, 'Content-Type': 'application/json' },
            body: BuildPushBody(pRows),
            // A redirect would send the token somewhere the owner didn't choose.
            redirect: 'error',
            signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
        });
        if (tmpRes.ok) return { ok: true };
        return { ok: false, reason: `HiBeam answered HTTP ${tmpRes.status}` };
    }
    catch (tmpErr)
    {
        const tmpCode = tmpErr && tmpErr.cause && tmpErr.cause.code ? tmpErr.cause.code : (tmpErr && tmpErr.name) || 'error';
        return { ok: false, reason: `could not reach HiBeam (${tmpCode})` };
    }
}
