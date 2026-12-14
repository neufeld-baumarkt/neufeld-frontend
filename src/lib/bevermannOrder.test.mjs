import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBevermannOrder } from './bevermannOrder.mjs';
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
