const fs = require('fs'), path = require('path');
const PUB = path.resolve(__dirname, '../../public');
const page = (name, fb) => { try { return fs.readFileSync(path.join(PUB, name), 'utf8'); } catch { return fb; } };
const FIVE = '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Something went wrong | Mehrana</title><body style="font-family:Georgia,serif;background:#F5EFE4;color:#121F3B;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:1rem"><main><h1>Something went wrong</h1><p>Please try again in a moment.</p><p><a href="/" style="color:#713D3D">Back to Mehrana</a></p></main>';
// Must be registered after every route
module.exports = function (app) {
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((req, res) => res.status(404).type('html').send(page('404.html', '<h1>Page not found</h1>')));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || 500, client = status >= 400 && status < 500;
    if (!client) console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), method: req.method, url: req.originalUrl.split('?')[0],
      message: String((err && err.message) || err).slice(0, 300), stack: String((err && err.stack) || '').split('\n').slice(0, 4).join(' | ') }));
    if (!client) require('./notify').ops('err:' + req.method + ' ' + req.originalUrl.split('?')[0].slice(0, 80), 'Server error ' + status + ' on ' + req.method + ' ' + req.originalUrl.split('?')[0].slice(0, 80) + ' (' + ((err && (err.code || err.name)) || 'Error') + '). Details: journalctl -u mehrana-live');
    if (req.originalUrl.startsWith('/api')) {
      const msg = !client ? 'Something went wrong on our side. Please try again.' : status === 413 ? 'That request is too large.' : status === 400 ? 'That request could not be read.' : 'Request not allowed.';
      return res.status(status).json({ error: msg });
    }
    res.status(client ? 404 : 500).type('html').send(client ? page('404.html', '<h1>Page not found</h1>') : page('500.html', FIVE));
  });
};
