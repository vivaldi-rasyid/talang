import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routes } from '../server/routes.ts';
import { permissions, type Permission, type Role } from '../shared/roles.ts';
import { testSystem, visitor } from './helpers.ts';

const { url, db } = await testSystem();
const roles: Role[] = ['owner', 'bookkeeper', 'crew'];
const guarded = routes.filter((r) => r.access !== 'public');
const concrete = (path: string) => path.replace(/:\w+/g, 'does-not-exist');

test('every private endpoint refuses visitors without a session', async () => {
  assert.ok(guarded.length > 20);
  for (const r of guarded) assert.equal((await visitor(url).call(r.method.toUpperCase(), concrete(r.path), r.method === 'get' ? undefined : {})).status, 401, `${r.method} ${r.path}`);
});

test('every endpoint lets in exactly the roles in the table', async () => {
  for (const role of roles) {
    const v = await (await visitor(url).demo()).as(role);
    for (const r of guarded.filter((x) => x.access !== 'member')) {
      const { status } = await v.call(r.method.toUpperCase(), concrete(r.path), r.method === 'get' ? undefined : {});
      const allowed = (permissions[r.access as Permission] as readonly Role[]).includes(role);
      // Allowed requests may still fail on their made-up id or empty body, just never with "not allowed".
      if (allowed) assert.ok(status !== 403 && status !== 401 && status < 500, `${role} ${r.method} ${r.path}: ${status}`);
      else assert.equal(status, 403, `${role} ${r.method} ${r.path}`);
    }
  }
});

test('the rules that matter most, written out by hand', async () => {
  const keeper = await (await visitor(url).demo()).as('bookkeeper');
  const { id } = (await keeper.post('/pay-runs', { through: (await keeper.get('/pay-runs')).body.today })).body;
  assert.equal((await keeper.post(`/pay-runs/${id}/approve`)).status, 403);
  assert.equal((await keeper.post(`/pay-runs/${id}/pay`)).status, 403);
  assert.equal((await keeper.post('/moves', { key: 'x'.repeat(10), from: 'tank_tax', to: 'tank_free', amountCents: 1 })).status, 403);
  await keeper.as('crew');
  for (const path of ['/overview', '/ledger', '/invoices', '/pay-runs', '/status']) assert.equal((await keeper.get(path)).status, 403, path);
  assert.equal((await keeper.get('/hours')).status, 200);
});

test('one business can’t reach another', async () => {
  const [a, b] = await Promise.all([visitor(url).demo(), visitor(url).demo()]);
  const theirs = (await a.get('/invoices')).body.invoices;
  const sent = theirs.find((i: any) => i.status === 'sent'), draft = theirs.find((i: any) => i.status === 'draft');
  const run = (await a.get('/pay-runs')).body.runs[0];
  const customer = (await a.get('/customers')).body.customers[0];
  const entry = (await a.get('/ledger')).body.entries[0];
  const person = (await a.get('/me')).body.members[1];
  const line = { description: 'x', qty: 100, unitCents: 100 };
  assert.equal((await b.get(`/invoices/${sent._id}`)).status, 404);
  assert.equal((await b.post(`/invoices/${sent._id}/void`)).status, 404);
  assert.equal((await b.post(`/invoices/${draft._id}/send`)).status, 404);
  assert.equal((await b.call('DELETE', `/invoices/${draft._id}`)).status, 404);
  assert.equal((await b.get(`/pay-runs/${run._id}`)).status, 404);
  assert.equal((await b.post('/invoices', { customer: { id: customer._id }, lines: [line], dueInDays: 1 })).status, 404);
  assert.equal((await b.get(`/ledger?before=${entry._id}`)).status, 400);
  assert.equal((await b.post('/me/view-as', { memberId: person._id })).status, 404);
});

test('a customer’s link shows the invoice and nothing internal', async () => {
  const a = await visitor(url).demo();
  const invoice = (await a.get('/overview')).body.openInvoices[0];
  const page = await visitor(url).get(`/public/invoices/${invoice.payToken}`);
  assert.equal(page.status, 200);
  const text = JSON.stringify(page.body);
  for (const secret of ['businessId', 'reminders', 'split', 'wages', 'createdBy', '@']) assert.ok(!text.includes(secret), secret);
  assert.equal((await visitor(url).get('/public/invoices/guess')).status, 404);
});

test('sessions', async () => {
  const a = await visitor(url).demo();
  const stored = await db.sessions.find().toArray();
  assert.ok(stored.every((s) => /^[0-9a-f]{64}$/.test(s._id)));
  assert.equal((await a.call('POST', '/me/view-as', {}, { origin: 'https://evil.example' })).body.error.code, 'wrong_origin');
  await a.call('DELETE', '/me');
  assert.equal((await a.get('/me')).status, 401);
});

test('bad input gets a clear 400, never a crash', async () => {
  const a = await visitor(url).demo();
  const line = { description: 'x', qty: 100, unitCents: 100 };
  const base = { customer: { name: 'A', email: '' }, lines: [line], dueInDays: 1 };
  for (const body of [{}, { ...base, lines: [] }, { ...base, lines: [{ ...line, unitCents: 1.5 }] }, { ...base, lines: [{ ...line, unitCents: -5 }] }, { ...base, customer: { id: { $ne: null } } }, { ...base, totalCents: 1 }]) {
    assert.equal((await a.post('/invoices', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await a.get('/ledger?before[$ne]=1')).status, 200);
  assert.equal((await fetch(`${url}/api/invoices`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status, 400);
  assert.equal((await a.get('/nope')).status, 404);
});

test('the API reference lists every endpoint', async () => {
  const { body } = await visitor(url).get('/openapi.json');
  assert.equal(Object.values(body.paths).flatMap((p) => Object.keys(p as object)).length, routes.length);
});

test('the log never contains the secret part of a customer’s link', async () => {
  const lines: string[] = [];
  const system = await testSystem({}, (_level, message, fields) => lines.push(JSON.stringify({ message, ...fields })));
  const secret = 'abcdefghijklmnopqrstuvwx';
  assert.equal((await visitor(system.url).get(`/public/invoices/${secret}?ask=1`)).status, 404);
  await visitor(system.url).get(`/public/invoices/${secret}/checkouts/nope`);
  assert.ok(lines.some((l) => l.includes('/api/public/invoices/…')), lines.join('\n'));
  assert.ok(!lines.some((l) => l.includes(secret)), lines.join('\n'));
});
