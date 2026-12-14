const test = require('node:test'), assert = require('node:assert/strict');
const health = require('../src/lib/health');
const res = () => ({ code: 200, set() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
test('health is ok when the data can be read', () => { const r = res(); health({}, r); assert.equal(r.code, 200); assert.deepEqual(r.body, { ok: true }); });
