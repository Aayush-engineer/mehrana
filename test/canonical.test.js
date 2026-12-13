const test = require('node:test'), assert = require('node:assert/strict');
const canonical = require('../src/lib/canonical');
const run = (headers, url = '/x?y=1', method = 'GET') => {
  let out = { next: false };
  canonical({ headers, originalUrl: url, method }, { redirect: (c, u) => { out = { code: c, url: u }; } }, () => { out.next = true; });
  return out;
};
test('www goes to the bare domain', () => assert.deepEqual(run({ host: 'www.mehrana.in' }), { code: 301, url: 'https://mehrana.in/x?y=1' }));
test('plain http goes to https', () => assert.deepEqual(run({ host: 'mehrana.in', 'cf-visitor': '{"scheme":"http"}' }), { code: 301, url: 'https://mehrana.in/x?y=1' }));
test('https visits pass through', () => assert.equal(run({ host: 'mehrana.in', 'cf-visitor': '{"scheme":"https"}' }).next, true));
test('no Cloudflare header means no redirect, so it can never loop', () => assert.equal(run({ host: 'mehrana.in' }).next, true));
test('local and other hosts are untouched', () => {
  assert.equal(run({ host: '127.0.0.1:3000' }).next, true);
  assert.equal(run({ host: 'localhost:3001', 'cf-visitor': '{"scheme":"http"}' }).next, true);
});
test('posts keep their method', () => assert.equal(run({ host: 'www.mehrana.in' }, '/api/x', 'POST').code, 308));
