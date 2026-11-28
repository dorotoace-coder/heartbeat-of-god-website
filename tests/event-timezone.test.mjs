import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatEventDate, eventInputValue, eventInputToIso } from '../src/lib/format.ts';

test('Sunday UTC timestamp displays as 9 AM WAT in every viewer timezone', () => {
  const original = process.env.TZ;
  try {
    for (const zone of ['America/Winnipeg', 'Africa/Lagos', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      assert.equal(formatEventDate('2026-11-29T08:00:00Z').time, '9:00 AM WAT');
      assert.equal(eventInputValue('2026-11-29T08:00:00Z'), '2026-11-29T09:00');
      assert.equal(eventInputToIso('2026-11-29T09:00'), '2026-11-29T08:00:00.000Z');
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('WAT calendar date and editor handle midnight across UTC year boundary', () => {
  const iso = '2026-12-31T23:30:00Z';
  assert.match(formatEventDate(iso).full, /January 1, 2027/);
  assert.equal(eventInputValue(iso), '2027-01-01T00:30');
  assert.equal(eventInputToIso('2027-01-01T00:30'), '2026-12-31T23:30:00.000Z');
});
