import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseIcs, normalizeUrl, fetchIcs, makeUrlBox } from '../server/extcal.js';

const ICS = (body) => `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Work\r\n${body}\r\nEND:VCALENDAR\r\n`;

test('parseIcs expands weekly events, skips EXDATE and reads all-day events', () => {
  const r = parseIcs(ICS([
    'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Standup', 'DTSTART:20260105T150000Z', 'DTEND:20260105T153000Z', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE:20260112T150000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Trip', 'DTSTART;VALUE=DATE:20260110', 'DTEND;VALUE=DATE:20260112', 'END:VEVENT',
  ].join('\r\n')), { from: '2026-01-01', to: '2026-02-01', tz: 'UTC' });
  assert.equal(r.name, 'Work');
  const stand = r.events.filter((e) => e.title === 'Standup');
  assert.equal(stand.length, 3);
  const trip = r.events.find((e) => e.title === 'Trip');
  assert.ok(trip.allDay);
});

test('normalizeUrl accepts webcal and https only', () => {
  assert.equal(normalizeUrl('webcal://example.com/a.ics'), 'https://example.com/a.ics');
  assert.equal(normalizeUrl('ftp://example.com/a.ics'), null);
});

test('fetchIcs refuses private addresses', async () => {
  await assert.rejects(fetchIcs('https://intranet.test/a.ics', { lookup: async () => [{ address: '10.0.0.5', family: 4 }], fetchImpl: async () => { throw new Error('should not fetch'); } }));
});

test('subscription links are sealed at rest and survive a restart with the same key file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'extkey-')), keyFile = path.join(dir, 'extcal.key');
  const url = 'https://calendar.example.com/private-abc123/basic.ics';
  const sealed = makeUrlBox({ keyFile }).seal(url);
  assert.ok(sealed.startsWith('v1:') && !sealed.includes('abc123'));
  assert.equal(makeUrlBox({ keyFile }).open(sealed), url);
  assert.equal((fs.statSync(keyFile).mode & 0o777), 0o600);
  assert.throws(() => makeUrlBox({ key: 'ab'.repeat(32) }).open(sealed));
  fs.rmSync(dir, { recursive: true });
});
