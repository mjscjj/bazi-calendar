import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { siteBuild, makeStoreVersion } from '../server/app-version.js';

test('the site build changes with a page or a text, not with a picture', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-build-'));
  try {
    fs.mkdirSync(path.join(dir, 'art')); fs.mkdirSync(path.join(dir, 'js'));
    fs.writeFileSync(path.join(dir, 'js/a.js'), '1');
    const first = siteBuild(dir);
    fs.writeFileSync(path.join(dir, 'art/x.json'), '1');
    assert.equal(siteBuild(dir), first);
    fs.writeFileSync(path.join(dir, 'js/a.js'), '2');
    assert.notEqual(siteBuild(dir), first);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('the App Store version: asked once an hour, nothing without an app, silent when Apple does not answer', async () => {
  let calls = 0;
  const v = makeStoreVersion('1', async () => { calls++; return { json: async () => ({ results: [{ version: '1.0.6' }] }) }; });
  assert.deepEqual(await Promise.all([v(), v()]), ['1.0.6', '1.0.6']);
  assert.equal(await v(), '1.0.6'); assert.equal(calls, 1);
  assert.equal(await makeStoreVersion('', () => { throw new Error('asked'); })(), null);
  assert.equal(await makeStoreVersion('1', async () => { throw new Error('down'); }, {})(), null);
  assert.equal(await makeStoreVersion('1', async () => ({ json: async () => ({ results: [{ version: '<b>' }] }) }))(), null);
});
