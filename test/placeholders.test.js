const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const where = [['public', /\.html$/], ['client/js', /\.js$/], ['content', /\.json$/]];
const BAD = /\[EDIT\]|EDIT THIS|lorem ipsum|yourdomain\.com/i;
test('no unfinished placeholder text in anything visitors can see', () => {
  const hits = [];
  for (const [d, re] of where) {
    const dir = path.join(root, d); if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter(n => re.test(n)))
      fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => { if (BAD.test(line)) hits.push(d + '/' + f + ':' + (i + 1)); });
  }
  assert.deepEqual(hits, []);
});
