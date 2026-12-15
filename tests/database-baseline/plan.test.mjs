import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkPlan } from '../../scripts/check-private-access-plan.mjs';

const snapshot = {entries:75, versions:75, names:75, already_present:0, fingerprint:'reviewed'};
const older = Array.from({ length:65 }, (_,i) => 'fixture_' + i + '.sql').sort();
const candidate = '20261214222135_private_access_baseline.sql';
const files = [...older, candidate];
const repo = createHash('sha256').update(older.join('\n')).digest('hex');
const verify = (edits, inventory = files) => checkPlan({...snapshot,...edits}, inventory, 'reviewed', repo);

test('release review lists only the approved candidate', () => {
  assert.equal(verify({}), candidate);
});
test('refuse changed history, duplicates and prior application', () => {
  for (const change of [{entries:74},{names:74},{versions:74},{already_present:1},{fingerprint:'changed'}]) {
    assert.throws(() => verify(change));
  }
});
test('refuse extra, missing, renamed or duplicate local migrations', () => {
  for (const list of [older, [...files,'extra.sql'], ['changed.sql',...files.slice(1)], [...older.slice(1),candidate,candidate]]) {
    assert.throws(() => verify({}, list));
  }
});
