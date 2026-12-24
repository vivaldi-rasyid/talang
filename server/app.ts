import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { removeExpiredDemos } from './demo.ts';
import { AppError } from './errors.ts';
import { errorHandler, mount, requestLog, sameOriginOnly, type Services } from './http.ts';
import { addJob, runDueJobs, type Handlers } from './jobs.ts';
import { noticeBody, validSignature } from './kran-client.ts';
import type { Log } from './log.ts';
import { checkCheckout, recordPayment } from './payments.ts';
import { scanReminders } from './reminders.ts';
import { routes } from './routes.ts';

const HOUR = 3_600_000;
/** A checkout at the payment service is open for 30 minutes. After that there is nothing left to ask. */
const CHECKOUT_LIFE = 35 * 60_000;

export const jobHandlers = (db: Db, config: Config): Handlers => ({
  'checkout.check': async (job) => {
    if (await checkCheckout(db, config, job.ref)) return { done: true };
    const age = Date.now() - job.createdAt.getTime();
    if (age > CHECKOUT_LIFE) {
      await db.checkouts.updateOne({ _id: job.ref, status: 'open' }, { $set: { status: 'closed' } });
      return { done: true };
    }
    return { again: new Date(Date.now() + Math.min(5 * 60_000, Math.max(20_000, age))) };
  },
  'reminders.scan': async (job) => {
    if (!(await db.businesses.findOne({ _id: job.ref }))) return { done: true };
    await scanReminders(db, config, job.ref);
    return { again: new Date(Date.now() + HOUR) };
  },
  'demo.cleanup': async () => {
    await removeExpiredDemos(db);
    return { again: new Date(Date.now() + HOUR) };
  },
});

export const queueSystemJobs = (db: Db) => addJob(db, { key: 'demo.cleanup', kind: 'demo.cleanup', businessId: null, ref: '' });

export function createApp(db: Db, config: Config, log: Log) {
  const services: Services = { db, config, log };
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(requestLog(log));
  app.use((_req, res, next) => {
    res.set({
      'content-security-policy': "default-src 'self'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
      // Customer links are secret, so they are never passed on to another site.
      'referrer-policy': 'no-referrer',
      ...(config.secureCookies && { 'strict-transport-security': 'max-age=31536000' }),
    });
    next();
  });

  app.get('/healthz', (_req, res) => void res.json({ status: 'ok' }));
  app.get('/readyz', async (_req, res) => {
    const ok = await db.db.command({ ping: 1 }, { timeoutMS: 2000 }).then(() => true, () => false);
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'database unavailable' });
  });

  const api = express.Router();
  api.use((_req, res, next) => { res.set('cache-control', 'no-store'); next(); });

  // Called by the payment service. Needs the exact bytes that were signed, so it comes before the JSON parser.
  api.post('/webhooks/kran', express.raw({ type: () => true, limit: '20kb' }), async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!validSignature(config.kran.webhookSecret, req.get('kran-signature'), raw)) throw new AppError(401, 'bad_signature', 'The signature doesn’t match.');
    let json: unknown;
    try { json = JSON.parse(raw.toString('utf8')); } catch { throw new AppError(400, 'bad_request', 'The request couldn’t be read.'); }
    const notice = noticeBody.parse(json);
    const { outcome, businessId } = await recordPayment(db, notice.data);
    if (outcome === 'mismatch' || outcome === 'unknown_checkout') log('error', 'payment notice needs a person', { notice: notice.id, payment: notice.data.paymentId, outcome });
    const now = new Date();
    await db.notices.updateOne({ _id: notice.id }, {
      $inc: { deliveries: 1 }, $set: { lastAt: now },
      $setOnInsert: { businessId, paymentId: notice.data.paymentId, amountCents: notice.data.amountCents, outcome, firstAt: now },
    }, { upsert: true });
    res.json({ outcome });
  });

  // For hosts without a long-running process: a scheduler calls this instead.
  api.post('/internal/run-jobs', async (req, res) => {
    const given = Buffer.from(req.get('authorization') ?? '');
    const wanted = Buffer.from(`Bearer ${config.internalSecret}`);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw new AppError(401, 'signed_out', 'Not allowed.');
    res.json({ ran: await runDueJobs(db, jobHandlers(db, config), log) });
  });

  api.use(sameOriginOnly(config));
  api.use(express.json({ limit: '100kb' }));
  mount(api, services, routes);
  api.use(() => { throw new AppError(404, 'not_found', 'There is no such endpoint.'); });
  app.use('/api', api);

  const web = fileURLToPath(new URL('../dist/web', import.meta.url));
  if (existsSync(web)) {
    app.use('/assets', express.static(`${web}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(web, { index: false }));
    app.get('/{*path}', (_req, res) => { res.set('cache-control', 'no-cache'); res.sendFile('index.html', { root: web }); });
  }
  app.use(errorHandler(log));
  return app;
}
