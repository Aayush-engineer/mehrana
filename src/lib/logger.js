// One JSON line per request. Never logs bodies or query strings.
module.exports = function (app) {
  const all = process.env.LOG_REQUESTS === '1' || process.env.NODE_ENV === 'production';
  app.use((req, res, next) => {
    const t = process.hrtime.bigint();
    res.on('finish', () => {
      const p = req.originalUrl.split('?')[0];
      if (/^\/(assets|img)\//.test(p) || p === '/healthz' || p === '/favicon.ico') return;
      if (!all && res.statusCode < 400) return;
      console.log(JSON.stringify({ level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', at: new Date().toISOString(),
        method: req.method, url: p, status: res.statusCode, ms: Math.round(Number(process.hrtime.bigint() - t) / 1e6), ip: req.ip }));
    });
    next();
  });
};
