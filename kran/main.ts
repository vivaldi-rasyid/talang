import { connectKran, createKran, deliverDue, loadKranConfig } from './app.ts';

const config = loadKranConfig();
const db = await connectKran(config);
const log = (message: string, fields = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), level: 'info', service: 'kran', message, ...fields }));
const server = createKran(db, config).listen(config.port, () => log('kran is up', { port: config.port }));

let busy = false;
const timer = setInterval(async () => {
  if (busy) return;
  busy = true;
  await deliverDue(db, config).catch((e) => log('delivery failed', { error: String(e) }));
  busy = false;
}, 3000);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    clearInterval(timer);
    setTimeout(() => process.exit(1), 10_000).unref();
    await new Promise((done) => { server.close(done); server.closeIdleConnections(); });
    await db.client.close();
    process.exit(0);
  });
}
