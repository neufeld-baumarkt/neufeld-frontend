import test from 'node:test';
import assert from 'node:assert/strict';
import { inactivityState } from './inactivityPolicy.mjs';

const start = Date.UTC(2026, 11, 7, 9);
const session = {
  receivedAt: start, serverTime: new Date(start).toISOString(),
  idleExpiresAt: new Date(start + 600_000).toISOString(), expiresAt: new Date(start + 28_800_000).toISOString(),
};

test('zeigt die Warnung exakt bei 09:50 mit zehn Sekunden bis zur Abmeldung', () => {
  assert.deepEqual(inactivityState(session, start + 589_999), { nextCheckMs: 1 });
  assert.deepEqual(inactivityState(session, start + 590_000), { warningSeconds: 10, nextCheckMs: 1000 });
  assert.deepEqual(inactivityState(session, start + 599_999), { warningSeconds: 1, nextCheckMs: 1 });
  assert.equal(inactivityState(session, start + 600_000).expired, 'inactive');
});

test('bewertet Standby anhand des absoluten Serverzeitpunkts', () => {
  assert.equal(inactivityState(session, start + 13 * 60_000).expired, 'inactive');
});

test('akzeptiert eine bestätigte Verlängerung und berücksichtigt die Client-Uhr', () => {
  const updated = {
    ...session, receivedAt: start + 595_200, serverTime: new Date(start + 595_000).toISOString(),
    idleExpiresAt: new Date(start + 1_195_000).toISOString(),
  };
  assert.deepEqual(inactivityState(updated, start + 600_000), { nextCheckMs: 585_200 });
});

test('eine Geräteausnahme hebt die absolute Sitzungsgrenze nicht auf', () => {
  const display = { ...session, idleExpiresAt: null };
  assert.deepEqual(inactivityState(display, start + 1_000_000), { nextCheckMs: 27_800_000 });
  assert.equal(inactivityState(display, start + 28_800_000).expired, 'ended');
  assert.equal(inactivityState({ ...session, expiresAt: new Date(start + 2000).toISOString() }, start + 2000).expired, 'ended');
});
