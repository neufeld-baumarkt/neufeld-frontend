import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSalesEntryDate } from './dashboardSales.mjs';

test('Tageswerte-Erfassung überspringt Sonntage auch über Monats- und Jahresgrenzen', () => {
  assert.equal(nextSalesEntryDate('2026-01-02'), '2026-01-03');
  assert.equal(nextSalesEntryDate('2026-01-03'), '2026-01-05');
  assert.equal(nextSalesEntryDate('2026-01-31'), '2026-02-02');
  assert.equal(nextSalesEntryDate('2026-01-18'), '2026-01-19');
  assert.equal(nextSalesEntryDate('2022-12-31'), '2023-01-02');
  assert.equal(nextSalesEntryDate(''), null);
});
