module.exports = function (server) {
  const log = (level, message, extra) => console.error(JSON.stringify({ level, at: new Date().toISOString(), message, ...extra }));
  process.on('unhandledRejection', r => log('error', 'unhandledRejection', { reason: String((r && r.stack) || r).slice(0, 400) }));
  process.on('uncaughtException', e => { log('fatal', 'uncaughtException', { stack: String((e && e.stack) || e).slice(0, 400) }); process.exit(1); });
  const stop = sig => { log('info', 'shutting down', { signal: sig }); server.close(() => process.exit(0)); if (server.closeIdleConnections) server.closeIdleConnections(); setTimeout(() => process.exit(1), 10000).unref(); };
  process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
};
