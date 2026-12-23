// What is newest, for the "there is a new version" notes in Flow Day (public/us/js/update.js):
// build: a fingerprint of the site's own pages and texts. It changes only when a release changed something people load.
// makeStoreVersion: the version of the iPhone app that can be had from the App Store right now, asked of Apple at most once an hour.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['art', 'fonts', 'geo']); // pictures and fonts: big, and nothing breaks with yesterday's
export function siteBuild(dir) {
  const hash = createHash('sha256');
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.isDirectory()) { if (rel || !SKIP.has(e.name)) walk(path.join(d, e.name), `${rel}${e.name}/`); } else if (/\.(js|css|html|json)$/.test(e.name)) hash.update(rel + e.name + '\0').update(fs.readFileSync(path.join(d, e.name)));
    }
  };
  walk(dir, '');
  return hash.digest('hex').slice(0, 12);
}

export function makeStoreVersion(id, fetchImpl, log = console) {
  let known = null, asked = 0, job = null;
  return async () => {
    if (!id) return null;
    if (Date.now() - asked > 3600000) {
      asked = Date.now();
      job = fetchImpl(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&country=us`, { signal: AbortSignal.timeout(5000) })
        .then((r) => r.json())
        .then((d) => { const v = String(d?.results?.[0]?.version || ''); if (/^\d+(\.\d+)*$/.test(v)) known = v; })
        .catch((e) => { log.info?.('[app version] ' + (e?.message || e)); })
        .finally(() => { job = null; });
    }
    if (job && !known) await job; // the first asker waits; later ones get what is known while it is looked up again
    return known;
  };
}
