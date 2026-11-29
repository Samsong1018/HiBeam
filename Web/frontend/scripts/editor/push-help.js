// ============================================================
// PUSH SOURCE HELP
// Pure text helpers for the one-time "your token" panel: where a push source
// listens and an example call. The example reads the token from an
// environment variable, so it can be pasted into a terminal or a script
// without the secret ending up in shell history.
// ============================================================

// "https://hibeam.example" + "src_abc" -> "https://hibeam.example/api/ingest/src_abc"
export function ingestUrl(origin, sourceId) {
  return `${String(origin).replace(/\/+$/, '')}/api/ingest/${encodeURIComponent(sourceId)}`;
}

export function curlExample(url) {
  return [
    `curl -X POST '${url}' \\`,
    '  -H "Authorization: Bearer $HIBEAM_PUSH_TOKEN" \\',
    '  -H "Content-Type: application/json" \\',
    '  -d \'{"rows":[{"host":"box-1","cpuPct":12.5}]}\'',
  ].join('\n');
}
