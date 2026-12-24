// The online demo. Vercel serves the pages itself and runs this file as one function for /api and /kran.
// Kran lives in the same deployment to keep the hosting free, but Talang still only reaches it over HTTP.
import { createHmac } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { attachDatabasePool, waitUntil } from '@vercel/functions';
import express from 'express';
import { connectKran, createKran, deliverDue, loadKranConfig } from '../kran/app.ts';
import { createApp, jobHandlers, queueSystemJobs } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { connect, prepareSchema } from '../server/db.ts';
import { runDueJobs } from '../server/jobs.ts';
import { createLog } from '../server/log.ts';

function settings(env = process.env) {
  const mongoUrl = env.MONGO_URL || env.MONGODB_URI;
  if (!mongoUrl) throw new Error('Connect a MongoDB database to this project first.');
  const publicUrl = env.PUBLIC_URL || `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  // Both sides of every secret are in this deployment, so they are worked out from the one secret it already has.
  const secret = (name: string) => env[name] || createHmac('sha256', mongoUrl).update(name).digest('hex');
  return {
    ...env, NODE_ENV: 'production', TRUST_PROXY: '1', MONGO_URL: mongoUrl, PUBLIC_URL: publicUrl,
    KRAN_URL: `${publicUrl}/kran`, KRAN_PUBLIC_URL: `${publicUrl}/kran`,
    MERCHANT_WEBHOOK_URL: `${publicUrl}/api/webhooks/kran`, MERCHANT_RETURN_ORIGIN: publicUrl,
    KRAN_KEY: secret('KRAN_KEY'), KRAN_WEBHOOK_SECRET: secret('KRAN_WEBHOOK_SECRET'), INTERNAL_SECRET: secret('INTERNAL_SECRET'),
  };
}

async function start() {
  const env = settings();
  const config = loadConfig(env);
  const kranConfig = loadKranConfig(env);
  const log = createLog(config.logging);
  const [db, kranDb] = await Promise.all([connect(config.mongoUrl, config.dbName), connectKran(kranConfig)]);
  attachDatabasePool(db.client);
  attachDatabasePool(kranDb.client);
  await prepareSchema(db.db);
  await queueSystemJobs(db);
  // Every page asks the database several things in a row, so the two regions should be the same one.
  const { tags } = await db.db.command({ hello: 1 });
  log('info', 'talang is up', { functionRegion: process.env.VERCEL_REGION, databaseRegion: tags?.region });

  // Nothing keeps running between visits, so each visit also does the background work that is due.
  let last = 0;
  const catchUp = async () => {
    if (Date.now() - last < 2000) return;
    last = Date.now();
    await Promise.all([runDueJobs(db, jobHandlers(db, config), log), deliverDue(kranDb, kranConfig)]);
  };

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    waitUntil(new Promise<void>((done) => res.once('close', () => {
      catchUp().catch((e) => log('error', 'background work failed', { error: String(e) })).finally(done);
    })));
    next();
  });
  app.use('/kran', createKran(kranDb, kranConfig));
  app.use(createApp(db, config, log));
  return app;
}

let app: ReturnType<typeof start> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    app ??= start();
    (await app)(req, res);
  } catch (e) {
    app = undefined; // the next request tries again
    console.error(JSON.stringify({ at: new Date().toISOString(), level: 'error', message: 'could not start', error: String(e) }));
    res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ error: { code: 'unavailable', message: 'The database can’t be reached right now. Try again in a minute.' } }));
  }
}
