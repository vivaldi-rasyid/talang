import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MongoClient, type Collection } from 'mongodb';
import { z } from 'zod';
import { checkoutPage, messagePage, pageWords, type PageLang } from './page.ts';

// Kran ("tap") is a pretend payment service. It has its own database and shares no code with Talang: the two only talk
// over HTTP, the way a business talks to a real payment company. No real money and no card numbers are involved.

export type KranConfig = {
  port: number; mongoUrl: string; dbName: string; publicUrl: string;
  key: string; webhookSecret: string; webhookUrl: string; returnOrigin: string;
};
export function loadKranConfig(env: Record<string, string | undefined> = process.env): KranConfig {
  const need = (name: string, local: string) => {
    const value = env[name] || (env.NODE_ENV === 'production' ? '' : local);
    if (!value) throw new Error(`Set ${name}. There is no default in production.`);
    return value;
  };
  return {
    port: Number(env.PORT || 3202),
    mongoUrl: need('MONGO_URL', 'mongodb://127.0.0.1:27018/?directConnection=true'), dbName: env.KRAN_DB_NAME || 'kran',
    publicUrl: need('KRAN_PUBLIC_URL', 'http://localhost:3202').replace(/\/$/, ''),
    key: need('KRAN_KEY', 'local-only-key'), webhookSecret: need('KRAN_WEBHOOK_SECRET', 'local-only-webhook-secret'),
    webhookUrl: need('MERCHANT_WEBHOOK_URL', 'http://localhost:3201/api/webhooks/kran'),
    returnOrigin: new URL(need('MERCHANT_RETURN_ORIGIN', 'http://localhost:3200')).origin,
  };
}

type Checkout = {
  _id: string; idempotencyKey: string; reference: string; amountCents: number; currency: string; description: string; returnUrl: string;
  status: 'open' | 'paid' | 'declined' | 'expired'; paymentId: string | null; createdAt: Date; expiresAt: Date;
};
type Notice = { _id: string; body: string; status: 'waiting' | 'delivered' | 'dead'; attempts: number; nextAt: Date; copies: number };
export type KranDb = { client: MongoClient; checkouts: Collection<Checkout>; notices: Collection<Notice> };

export async function connectKran(config: KranConfig): Promise<KranDb> {
  const client = new MongoClient(config.mongoUrl, { serverSelectionTimeoutMS: 5000, maxPoolSize: 10 });
  await client.connect();
  const db = client.db(config.dbName);
  const store = { client, checkouts: db.collection<Checkout>('checkouts'), notices: db.collection<Notice>('notices') };
  await Promise.all([
    store.checkouts.createIndexes([{ key: { idempotencyKey: 1 }, unique: true }, { key: { createdAt: 1 }, expireAfterSeconds: 7 * 86_400 }]),
    store.notices.createIndexes([{ key: { status: 1, nextAt: 1 } }, { key: { nextAt: 1 }, expireAfterSeconds: 7 * 86_400 }]),
  ]);
  return store;
}

const id = (prefix: string) => `${prefix}_${randomBytes(12).toString('hex')}`;
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const LIFE_MS = 30 * 60_000;
const MAX_ATTEMPTS = 6;

/** Sends every notice that is due. Anything but a 2xx answer means "try again later". */
export async function deliverDue(db: KranDb, config: KranConfig, now = new Date()): Promise<number> {
  let sent = 0;
  for (;;) {
    // Moving nextAt forward first keeps a second worker from sending the same notice at the same time.
    const notice = await db.notices.findOneAndUpdate(
      { status: 'waiting', nextAt: { $lte: now } }, [{ $set: { attempts: { $add: ['$attempts', 1] }, nextAt: new Date(now.getTime() + 60_000) } }], { sort: { nextAt: 1 }, returnDocument: 'after' });
    if (!notice) return sent;
    const t = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', config.webhookSecret).update(`${t}.${notice.body}`).digest('hex');
    const send = () => fetch(config.webhookUrl, {
      method: 'POST', body: notice.body, signal: AbortSignal.timeout(8000), redirect: 'error',
      headers: { 'content-type': 'application/json', 'kran-signature': `t=${t},v1=${signature}` },
    }).then((r) => r.ok, () => false);
    const ok = (await Promise.all(Array.from({ length: notice.copies }, send))).some(Boolean);
    const next = { nextAt: new Date(now.getTime() + 5_000 * 4 ** (notice.attempts - 1)) };
    await db.notices.updateOne({ _id: notice._id }, { $set: ok ? { status: 'delivered' } : notice.attempts >= MAX_ATTEMPTS ? { status: 'dead' } : next });
    if (ok) sent++;
  }
}

const createInput = z.strictObject({
  reference: z.string().min(1).max(100), amountCents: z.int().min(1).max(1_000_000_000), currency: z.string().regex(/^[A-Z]{3}$/),
  description: z.string().max(200), returnUrl: z.url().max(500),
});
const choice = z.object({ action: z.enum(['approve', 'decline']), notice: z.enum(['once', 'twice', 'lost']).default('once') });

export function createKran(db: KranDb, config: KranConfig) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${config.returnOrigin}; frame-ancestors 'none'; base-uri 'none'`,
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
    });
    next();
  });
  app.get('/healthz', (_req, res) => void res.json({ status: 'ok' }));

  const view = (c: Checkout) => ({
    id: c._id, url: `${config.publicUrl}/checkout/${c._id}`, amountCents: c.amountCents, currency: c.currency, paymentId: c.paymentId,
    status: c.status === 'open' && c.expiresAt <= new Date() ? 'expired' as const : c.status,
  });

  const v1 = express.Router();
  v1.use((req, res, next) => (same(req.get('authorization') ?? '', `Bearer ${config.key}`) ? next() : void res.status(401).json({ error: 'Wrong key' })));
  v1.use(express.json({ limit: '10kb' }));
  v1.post('/checkouts', async (req, res) => {
    const input = createInput.parse(req.body);
    if (new URL(input.returnUrl).origin !== config.returnOrigin) return void res.status(400).json({ error: 'returnUrl belongs to another site' });
    const idempotencyKey = z.string().min(8).max(100).parse(req.get('idempotency-key'));
    const now = new Date();
    // The same key always gives the same checkout, so a repeated request can't charge twice.
    const checkout = await db.checkouts.findOneAndUpdate({ idempotencyKey }, {
      $setOnInsert: { _id: id('kco'), ...input, status: 'open', paymentId: null, createdAt: now, expiresAt: new Date(now.getTime() + LIFE_MS) },
    }, { upsert: true, returnDocument: 'after' });
    res.json(view(checkout!));
  });
  v1.get('/checkouts/:id', async (req, res) => {
    const checkout = await db.checkouts.findOne({ _id: req.params.id });
    if (!checkout) return void res.status(404).json({ error: 'No such checkout' });
    res.json(view(checkout));
  });
  app.use('/v1', v1);

  // The shop says which language its customer reads. It only changes the words on this page.
  const langOf = (req: Request): PageLang => (req.query.lang === 'id' ? 'id' : 'en');
  const back = (c: Checkout, result: string) => { const url = new URL(c.returnUrl); url.searchParams.set('result', result); return url.toString(); };

  app.get('/checkout/:id', async (req, res) => {
    const lang = langOf(req);
    const w = pageWords[lang];
    const c = await db.checkouts.findOne({ _id: req.params.id });
    if (!c) return void res.status(404).send(messagePage(w.missing, null, lang));
    if (view(c).status !== 'open') return void res.send(messagePage(c.status === 'paid' ? w.alreadyPaid : w.closed, c.returnUrl, lang));
    res.send(checkoutPage(c, lang));
  });

  app.post('/checkout/:id', express.urlencoded({ extended: false, limit: '2kb' }), async (req, res) => {
    const { action, notice } = choice.parse(req.body);
    const open = { _id: String(req.params.id), status: 'open' as const, expiresAt: { $gt: new Date() } };
    if (action === 'decline') {
      const c = await db.checkouts.findOneAndUpdate(open, { $set: { status: 'declined' } });
      return c ? res.redirect(303, back(c, 'declined')) : res.redirect(303, `${config.publicUrl}/checkout/${open._id}?lang=${langOf(req)}`);
    }
    const paymentId = id('pay');
    // The payment and the notice about it are saved together, so there is never one without the other.
    const c = await db.client.withSession((session) => session.withTransaction(async () => {
      const paid = await db.checkouts.findOneAndUpdate(open, { $set: { status: 'paid', paymentId } }, { session, returnDocument: 'after' });
      if (paid && notice !== 'lost') {
        const body = JSON.stringify({
          id: id('evt'), type: 'payment.succeeded',
          data: { paymentId, reference: paid.reference, amountCents: paid.amountCents, currency: paid.currency },
        });
        await db.notices.insertOne({ _id: id('ntc'), body, status: 'waiting', attempts: 0, nextAt: new Date(), copies: notice === 'twice' ? 2 : 1 }, { session });
      }
      return paid;
    }));
    if (!c) return res.redirect(303, `${config.publicUrl}/checkout/${open._id}?lang=${langOf(req)}`);
    await deliverDue(db, config).catch(() => 0); // the timer retries whatever fails here
    res.redirect(303, back(c, 'paid'));
  });

  app.use((_req, res) => void res.status(404).json({ error: 'Not found' }));
  app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (e instanceof z.ZodError) return void res.status(400).json({ error: e.issues[0]?.message ?? 'Bad request' });
    const status = (e as { status?: number }).status ?? 500;
    if (status >= 500) console.error(JSON.stringify({ at: new Date().toISOString(), level: 'error', service: 'kran', error: String(e) }));
    res.status(status).json({ error: status >= 500 ? 'Something broke' : 'Bad request' });
  });
  return app;
}
