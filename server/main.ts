import { createApp, jobHandlers, queueSystemJobs } from './app.ts';
import { loadConfig } from './config.ts';
import { connect, prepareSchema } from './db.ts';
import { startWorker } from './jobs.ts';
import { createLog } from './log.ts';

const config = loadConfig();
const log = createLog(config.logging);
const db = await connect(config.mongoUrl, config.dbName);
await prepareSchema(db.db);
await queueSystemJobs(db);

const server = createApp(db, config, log).listen(config.port, () => log('info', 'talang is up', { port: config.port, url: config.publicUrl, ai: config.ai !== null }));
const stopWorker = startWorker(db, jobHandlers(db, config), config, log);

// Finish what is running, then leave.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    log('info', 'stopping', { signal });
    setTimeout(() => process.exit(1), 10_000).unref();
    await Promise.all([stopWorker(), new Promise((done) => { server.close(done); server.closeIdleConnections(); })]);
    await db.client.close();
    process.exit(0);
  });
}
