import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { deliverDue } from '../kran/app.ts';
import { jobHandlers } from '../server/app.ts';
import { runDueJobs } from '../server/jobs.ts';
import { validSignature } from '../server/kran-client.ts';
import { checkBooks } from '../server/ledger.ts';
import { testSystem, visitor } from './helpers.ts';

const sys = await testSystem();
const { url, db, config, kran, kranConfig } = sys;
const quiet = () => {};

async function customer() {
  const owner = await visitor(url).demo();
  const invoice = (await owner.get('/overview')).body.openInvoices[0];
  const anyone = visitor(url);
  const path = `/public/invoices/${invoice.payToken}`;
  return {
    owner, invoice, path, anyone, view: async () => (await anyone.get(path)).body,
    pay: async (amountCents: number, choice: Record<string, string>) => {
      const started = await anyone.post(`${path}/checkouts`, { amountCents });
      assert.equal(started.status, 200, JSON.stringify(started.body));
      const res = await fetch(started.body.url, { method: 'POST', body: new URLSearchParams(choice), redirect: 'manual' });
      assert.equal(res.status, 303);
      const back = new URL(res.headers.get('location')!);
      return { back, checkout: back.searchParams.get('checkout')! };
    },
  };
}

test('pay part, then the rest', async () => {
  const c = await customer();
  const { back, checkout } = await c.pay(10_000, { action: 'approve', notice: 'once' });
  assert.equal(back.origin, url);
  assert.equal(back.searchParams.get('result'), 'paid');
  assert.equal((await c.anyone.get(`${c.path}/checkouts/${checkout}`)).body.status, 'paid');
  assert.equal((await c.view()).status, 'part_paid');
  await c.pay((await c.view()).remainingCents, { action: 'approve', notice: 'once' });
  const done = await c.view();
  assert.equal(done.status, 'paid');
  assert.equal(done.payments.length, 2);
  assert.equal((await c.anyone.post(`${c.path}/checkouts`, { amountCents: 100 })).status, 409);
  assert.equal((await c.owner.get('/status')).body.books.ok, true);
});

test('a notice that arrives twice at the same moment counts once', async () => {
  const c = await customer();
  await c.pay(20_000, { action: 'approve', notice: 'twice' });
  const { notices, books } = (await c.owner.get('/status')).body;
  assert.equal(notices.length, 1);
  assert.equal(notices[0].deliveries, 2);
  assert.equal((await c.view()).payments.length, 1);
  assert.equal(books.ok, true);
});

test('a lost notice: the background job finds the payment anyway', async () => {
  const c = await customer();
  const { checkout } = await c.pay(20_000, { action: 'approve', notice: 'lost' });
  assert.equal((await c.anyone.get(`${c.path}/checkouts/${checkout}`)).body.status, 'open');
  const later = () => new Date(Date.now() + 21_000);
  await runDueJobs(db, jobHandlers(db, config), quiet, later);
  assert.equal((await c.anyone.get(`${c.path}/checkouts/${checkout}`)).body.status, 'paid');
  assert.equal((await c.view()).payments.length, 1);
});

test('a lost notice: the customer’s page can ask right away', async () => {
  const c = await customer();
  const { checkout } = await c.pay(20_000, { action: 'approve', notice: 'lost' });
  assert.equal((await c.anyone.get(`${c.path}/checkouts/${checkout}?ask=1`)).body.status, 'paid');
});

test('declining costs nothing, and the checkout can’t be paid afterwards', async () => {
  const c = await customer();
  const { url: page } = (await c.anyone.post(`${c.path}/checkouts`, { amountCents: 500 })).body;
  const answer = (action: string) => fetch(page, { method: 'POST', body: new URLSearchParams({ action }), redirect: 'manual' });
  assert.match((await answer('decline')).headers.get('location')!, /result=declined/);
  assert.doesNotMatch((await answer('approve')).headers.get('location')!, /result=paid/);
  assert.equal((await db.payments.countDocuments({ invoiceId: c.invoice._id, checkoutId: { $ne: null } })), 0);
});

test('amounts are checked by the server', async () => {
  const c = await customer();
  assert.equal((await c.anyone.post(`${c.path}/checkouts`, { amountCents: c.invoice.remainingCents + 1 })).body.error.code, 'too_much');
  for (const amountCents of [0, -5, 1.5, 99]) assert.equal((await c.anyone.post(`${c.path}/checkouts`, { amountCents })).status, 400);
});

test('notices without a fresh, correct signature are refused', async () => {
  const body = JSON.stringify({ id: 'evt_x', type: 'payment.succeeded', data: { paymentId: 'p', reference: 'r', amountCents: 1, currency: 'AUD' } });
  const sign = (t: number, secret = config.kran.webhookSecret) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
  const now = Math.floor(Date.now() / 1000);
  const send = (signature: string, b = body) => fetch(`${url}/api/webhooks/kran`, { method: 'POST', body: b, headers: { 'kran-signature': signature } }).then((r) => r.status);
  assert.equal(await send(sign(now)), 200);
  assert.equal(await send(sign(now, 'wrong')), 401);
  assert.equal(await send(sign(now - 1000)), 401);
  assert.equal(await send(sign(now), body.replace(':1,', ':9,')), 401);
  assert.equal(await send(''), 401);
  assert.equal(validSignature('s', undefined, Buffer.from('')), false);
});

test('Kran keeps trying while Talang is unreachable', async () => {
  const c = await customer();
  const away = { ...kranConfig, webhookUrl: 'http://127.0.0.1:9/' };
  await kran.notices.updateMany({}, { $set: { status: 'delivered' } });
  const { checkout } = await c.pay(5_000, { action: 'approve', notice: 'once' });
  // Put the delivery back and let it fail once, then succeed.
  await db.notices.deleteMany({});
  const notice = (await kran.notices.find().sort({ _id: -1 }).toArray()).find((n) => n.body.includes(checkout))!;
  await kran.notices.updateOne({ _id: notice._id }, { $set: { status: 'waiting', attempts: 0, nextAt: new Date() } });
  assert.equal(await deliverDue(kran, away), 0);
  assert.equal((await kran.notices.findOne({ _id: notice._id }))!.status, 'waiting');
  assert.equal(await deliverDue(kran, kranConfig, new Date(Date.now() + 60_000)), 1);
  assert.equal((await c.view()).payments.filter((p: any) => p.amountCents === 5_000).length, 1);
});

test('when Kran is down, the customer is told nothing was charged', async () => {
  const c = await customer();
  const before = (await c.view()).paidCents;
  sys.bank.closeAllConnections();
  await new Promise((r) => sys.bank.close(r));
  const { status, body } = await c.anyone.post(`${c.path}/checkouts`, { amountCents: 5_000 });
  assert.equal(status, 502);
  assert.match(body.error.message, /Nothing was charged/);
  assert.equal((await c.view()).paidCents, before);
  const s = (await c.owner.get('/status')).body;
  assert.equal(s.payments.ok, false);
  assert.equal((await checkBooks(db, (await db.checkouts.findOne({ invoiceId: c.invoice._id }))!.businessId)).ok, true);
});
