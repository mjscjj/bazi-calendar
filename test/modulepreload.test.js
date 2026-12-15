// The home page lists every script it starts with (modulepreload), so the browser fetches them at once instead of
// discovering them one import at a time. The list is generated from the imports; this fails when it goes stale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('public/us/index.html lists every startup module (run node scripts/modulepreload.mjs if this fails)', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ['scripts/modulepreload.mjs', '--check'], { stdio: 'pipe' }));
});
