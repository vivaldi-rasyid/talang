// Walks through the main story against a running system: open the demo, get refused, get paid, pay the crew.
// Usage: npm run smoke, or npm run smoke -- http://localhost:3200
import assert from 'node:assert/strict';

const base = (process.argv[2] ?? 'http://localhost:3200').replace(/\/$/, '');
let cookie = '';
async function call(method: string, path: string, body?: unknown, expected = 200): Promise<any> {
  const res = await fetch(`${base}/api${path}`, { method, headers: { cookie, ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  cookie = /talang_session=[\w-]+/.exec(res.headers.get('set-cookie') ?? '')?.[0] ?? cookie;
  const json = await res.json();
  assert.equal(res.status, expected, `${method} ${path}: ${JSON.stringify(json)}`);
  return json;
}
const step = (text: string) => console.log(`ok  ${text}`);

const home = await fetch(base);
assert.match(await home.text(), /<title>Talang/);
step('the web app is served');

await call('POST', '/demo', {});
step('a demo opens without an account');

const { today } = await call('GET', '/pay-runs');
const run = (await call('POST', '/pay-runs', { through: today })).id;
await call('POST', `/pay-runs/${run}/approve`, {});
assert.equal((await call('POST', `/pay-runs/${run}/pay`, {}, 409)).error.code, 'tank_short');
step('paying the crew is refused while the wages tank is short');

const { openInvoices } = await call('GET', '/overview');
const invoice = openInvoices.toSorted((a: any, b: any) => b.remainingCents - a.remainingCents)[0];
const link = `/public/invoices/${invoice.payToken}`;
for (const [notice, share] of [['twice', 0.5], ['lost', 1]] as const) {
  const left = (await call('GET', link)).remainingCents;
  const { url } = await call('POST', `${link}/checkouts`, { amountCents: Math.round(left * share) });
  const paid = await fetch(url, { method: 'POST', body: new URLSearchParams({ action: 'approve', notice }), redirect: 'manual' });
  const back = new URL(paid.headers.get('location')!);
  assert.equal(back.searchParams.get('result'), 'paid');
  assert.equal((await call('GET', `${link}/checkouts/${back.searchParams.get('checkout')}${notice === 'lost' ? '?ask=1' : ''}`)).status, 'paid');
}
const settled = await call('GET', link);
assert.equal(settled.status, 'paid');
step('a customer pays in two parts, one notice doubled and one lost');

await call('POST', `/pay-runs/${run}/pay`, {});
step('now the crew is paid');

const { books, payments } = await call('GET', '/status');
assert.ok(books.ok && payments.ok);
step(`the books add up over ${books.entries} entries`);
await call('DELETE', '/me');
