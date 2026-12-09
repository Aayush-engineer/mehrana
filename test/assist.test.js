const test = require('node:test'), assert = require('node:assert/strict');
const { suggest, budget } = require('../src/routes/assist');
const L = [
  { id: 1, name: 'Oak Cabinet', category: 'furniture', price: 38500, tag: 'Hand-carved' },
  { id: 2, name: 'Brass Elephant', category: 'handicrafts', price: 2500, tag: 'Gift' },
  { id: 3, name: 'Enamel Wall Clock', category: 'wall-clocks', price: 4200, tag: 'Meenakari' },
  { id: 4, name: 'Jaali Clock', category: 'wall-clocks', price: 9000, tag: 'Jaali' },
  { id: 5, name: 'Sold Out Lamp', category: 'handicrafts', price: 1000, tag: 'Gift', soldOut: true },
];
const ids = q => suggest(q, L).items.map(i => i.id);
test('budget is read from natural phrases', () => {
  assert.equal(budget('a gift under 10,000'), 10000);
  assert.equal(budget('clock below 5k'), 5000);
  assert.equal(budget('budget of 20000'), 20000);
  assert.equal(budget('something nice'), null);
});
test('suggestions respect category and budget', () => {
  assert.deepEqual(ids('wall clock under 5000'), [3]);
  assert.deepEqual(ids('gift under 3000'), [2]);
  assert.deepEqual(ids('I want a cabinet'), [1]);
});
test('a budget alone returns what fits, dearest first', () => assert.deepEqual(ids('under 5000'), [3, 2]));
test('sold-out pieces are never suggested', () => assert.ok(!ids('gift').includes(5)));
test('no match gives an empty list and a helpful reply', () => {
  assert.deepEqual(ids('zzzz qqqq'), []);
  assert.deepEqual(ids('under 100'), []);
  assert.match(suggest('zzzz', L).reply, /could not find/);
});
test('prices come from the data, not the question', () => assert.equal(suggest('clock under 5000', L).items[0].price, 4200));
