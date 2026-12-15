import test from 'node:test';
import assert from 'node:assert/strict';
import { planBevermannDelivery, summarizeBevermannOrder } from './bevermannOrder.mjs';
import { orderMeetsMinimumVe } from './orderUi.mjs';

const articles = [
  { id: 'test-a', supplier_article_no: 'test-dupe', ve_stueck: 5, ek_cent: 123, orderable: true },
  { id: 'test-b', supplier_article_no: 'test-dupe', ve_stueck: 8, ek_cent: 205, orderable: true },
  { id: 'test-c', ve_stueck: 10, ek_cent: 300, orderable: false },
];

test('pallet quantities are counted across articles with distinct IDs and exact cent amounts', () => {
  const order = summarizeBevermannOrder(articles, { 'test-a': '7', 'test-b': '8', 'test-c': '30' });
  assert.deepEqual(order.positions.map(({ article, units, cents }) => [article.id, units, cents]), [
    ['test-a', 35, 4305], ['test-b', 64, 13120],
  ]);
  assert.equal(order.totalCents, 17425);
  assert.equal(order.invalidQuantity, false);
  assert.equal(orderMeetsMinimumVe(order.pallets, 15), true);
  assert.equal(orderMeetsMinimumVe(order.pallets - 1, 15), false);
});

test('invalid and oversized quantities cannot qualify an order for preview', () => {
  for (const invalid of ['-2', '1.5', '1e3', 'abc', '9007199254740991']) {
    const order = summarizeBevermannOrder(articles, { 'test-a': invalid, 'test-b': '1' });
    assert.equal(order.invalidQuantity, true);
    assert.equal(order.pallets, 1);
  }
  assert.equal(summarizeBevermannOrder(articles, { 'test-a': '' }).invalidQuantity, false);
});

const profiles = Object.fromEntries(['Vreden', 'Ahaus', 'Telgte'].map((branch) => [
  branch, { firma: `Test ${branch}`, strasse: 'Testweg', ort: 'Testort' },
]));
const { positions } = summarizeBevermannOrder(articles, { 'test-a': '9', 'test-b': '6' });
const split = (target, amount, unit = 'karton') => ({
  zeilen: [{ target_filiale: target, einheit: unit, menge: amount }],
});
const plan = ({ splits, mode = 'both', ...overrides }) => planBevermannDelivery({
  positions, splits, source: 'Vreden', neighbor: 'Ahaus', profiles, mode, ...overrides,
});

test('direct neighboring delivery splits full pallets and exact amounts into two addressed blocks', () => {
  const delivery = plan({ splits: { 'test-a': split('Ahaus', 4), 'test-b': split('Ahaus', 16, 'stueck') } });
  assert.deepEqual(delivery.errors, []);
  assert.deepEqual(delivery.deliveries.map(({ branch, positions: rows, profile }) => [
    branch, rows.reduce((sum, row) => sum + row.quantity, 0), profile.firma,
  ]), [['Vreden', 9, 'Test Vreden'], ['Ahaus', 6, 'Test Ahaus']]);
  assert.equal(delivery.deliveries.flatMap((entry) => entry.positions).reduce((sum, row) => sum + row.cents, 0),
    positions.reduce((sum, row) => sum + row.cents, 0));
});

test('a split needs an explicit choice and an internal split keeps all pallets in the supplier order', () => {
  const splits = { 'test-a': split('Ahaus', 1) };
  assert.match(plan({ splits, mode: '' }).errors[0], /Bitte angeben/);
  const delivery = plan({ splits, mode: 'internal' });
  assert.deepEqual(delivery.errors, []);
  assert.equal(delivery.deliveries.length, 1);
  assert.deepEqual(delivery.deliveries[0].positions, positions);
  assert.deepEqual(delivery.allocations.get('test-a'), [{ target: 'Ahaus', units: 5 }]);
});

test('minimum direct delivery applies to both destinations independently', () => {
  const smallNeighbor = plan({ splits: { 'test-a': split('Ahaus', 1) } });
  assert.ok(smallNeighbor.errors.some((message) => /Ahaus.*Mirko oder Alex/.test(message)));
  const smallOrigin = plan({ splits: { 'test-a': split('Ahaus', 9), 'test-b': split('Ahaus', 1) } });
  assert.ok(smallOrigin.errors.some((message) => /Vreden.*Mirko oder Alex/.test(message)));
});

test('direct delivery rejects non-neighbors, several recipients and missing profiles', () => {
  assert.match(plan({ splits: { 'test-a': split('Telgte', 6) } }).errors[0], /nur für Vreden\/Ahaus/);
  assert.match(plan({ splits: { 'test-a': split('Ahaus', 6), 'test-b': split('Telgte', 6) } }).errors[0], /nur für Vreden\/Ahaus/);
  assert.match(plan({ splits: { 'test-a': split('Ahaus', 6) }, profiles: { Vreden: profiles.Vreden } }).errors[0], /Ahaus fehlen/);
});

test('loose pieces appear in the delivery but do not count as a full pallet', () => {
  const small = plan({ splits: { 'test-a': split('Ahaus', 29, 'stueck') } });
  assert.ok(small.errors.some((message) => /Ahaus \(5 volle Paletten\)/.test(message)));
  const delivery = plan({ splits: { 'test-a': split('Ahaus', 31, 'stueck') } });
  assert.deepEqual(delivery.errors, []);
  const [row] = delivery.deliveries[1].positions;
  assert.deepEqual([row.quantity, row.looseUnits, row.units], [6, 1, 31]);
});
