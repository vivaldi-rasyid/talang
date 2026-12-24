import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after } from 'node:test';
import { connectKran, createKran, loadKranConfig } from '../kran/app.ts';
import type { Actor } from '../server/actor.ts';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { connect, prepareSchema, type Db } from '../server/db.ts';
import { createDemo } from '../server/demo.ts';
import type { Log } from '../server/log.ts';
import type { Role } from '../shared/roles.ts';

const mongoUrl = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27018/?directConnection=true';
const quiet = () => {};

/** A real MongoDB with a database of its own, dropped afterwards. Transactions can't be tested against a fake. */
export async function testDb(): Promise<Db> {
  const db = await connect(mongoUrl, `talang_test_${randomBytes(6).toString('hex')}`).catch((e) => { throw new Error('Start MongoDB first: npm run db', { cause: e }); });
  await prepareSchema(db.db);
  after(async () => { await db.db.dropDatabase(); await db.client.close(); });
  return db;
}

export const testConfig = (more: Record<string, string> = {}) => loadConfig({ LOG: 'off', WORKER: 'off', ...more });

export async function demoActors(db: Db, config = testConfig()) {
  const { businessId } = await createDemo(db, config);
  const business = (await db.businesses.findOne({ _id: businessId }))!;
  const members = await db.members.find({ businessId }).toArray();
  const actor = (role: Role): Actor => { const m = members.find((x) => x.role === role)!; return { businessId, memberId: m._id, name: m.name, role, business }; };
  return { businessId, members, owner: actor('owner'), bookkeeper: actor('bookkeeper'), crew: actor('crew') };
}

const listen = async (server: Server) => { await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${(server.address() as AddressInfo).port}`; };

/** Talang and Kran running for real on spare ports, talking over HTTP. */
export async function testSystem(more: Record<string, string> = {}, log: Log = quiet) {
  const [web, bank] = [createServer(), createServer()];
  const [url, kranUrl] = await Promise.all([listen(web), listen(bank)]);
  const db = await testDb();
  const config = testConfig({ PUBLIC_URL: url, KRAN_URL: kranUrl, ...more });
  web.on('request', createApp(db, config, log));
  const kranConfig = loadKranConfig({ MONGO_URL: mongoUrl, KRAN_DB_NAME: `${db.db.databaseName}_kran`, KRAN_PUBLIC_URL: kranUrl, MERCHANT_WEBHOOK_URL: `${url}/api/webhooks/kran`, MERCHANT_RETURN_ORIGIN: url });
  const kran = await connectKran(kranConfig);
  bank.on('request', createKran(kran, kranConfig));
  after(async () => {
    for (const s of [web, bank]) { s.closeAllConnections(); s.close(); }
    await kran.client.db(kranConfig.dbName).dropDatabase();
    await kran.client.close();
  });
  return { db, config, kran, kranConfig, url, kranUrl, bank };
}

/** A tiny browser: remembers the cookie, speaks JSON. */
export function visitor(url: string) {
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(`${url}/api${path}`, {
      method, headers: { cookie, ...(body !== undefined && { 'content-type': 'application/json' }), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const set = res.headers.get('set-cookie');
    const token = set && /talang_session=([\w-]+)/.exec(set)?.[1];
    if (token) cookie = `talang_session=${token}`;
    return { status: res.status, body: await res.json() as any };
  };
  return {
    call, get: (p: string) => call('GET', p), post: (p: string, b: unknown = {}) => call('POST', p, b), forget: () => { cookie = ''; },
    async demo() { await call('POST', '/demo', {}); return this; },
    async as(role: Role) {
      const me = (await call('GET', '/me')).body;
      await call('POST', '/me/view-as', { memberId: me.members.find((m: any) => m.role === role)._id });
      return this;
    },
  };
}
