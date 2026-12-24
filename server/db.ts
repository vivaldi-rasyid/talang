import { createHash, randomBytes } from 'node:crypto';
import { MongoClient, type ClientSession, type Db as MongoDb, type Document, type IndexDescription } from 'mongodb';
import type * as T from './types.ts';

export type Db = Awaited<ReturnType<typeof connect>>;

export async function connect(url: string, name: string) {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5000, maxPoolSize: 20, ignoreUndefined: true });
  await client.connect();
  const db = client.db(name);
  return {
    client, db,
    businesses: db.collection<T.Business>('businesses'),
    members: db.collection<T.Member>('members'),
    sessions: db.collection<T.Session>('sessions'),
    customers: db.collection<T.Customer>('customers'),
    invoices: db.collection<T.Invoice>('invoices'),
    checkouts: db.collection<T.Checkout>('checkouts'),
    payments: db.collection<T.Payment>('payments'),
    accounts: db.collection<T.Account>('accounts'),
    entries: db.collection<T.Entry>('entries'),
    timeEntries: db.collection<T.TimeEntry>('timeEntries'),
    payRuns: db.collection<T.PayRun>('payRuns'),
    jobs: db.collection<T.Job>('jobs'),
    notices: db.collection<T.Notice>('notices'),
    activity: db.collection<T.Activity>('activity'),
    limits: db.collection<T.Limit>('limits'),
  };
}

/** Everything inside either happens or doesn't. The driver runs `work` again after a write conflict, so it must only touch the database. */
export function inTransaction<R>(db: Db, work: (session: ClientSession) => Promise<R>): Promise<R> {
  return db.client.withSession((session) =>
    session.withTransaction(() => work(session), {
      readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 10_000,
    }));
}

export const newId = (prefix: string) => `${prefix}_${randomBytes(10).toString('hex')}`;

const cents = { bsonType: ['int', 'long', 'double'], multipleOf: 1 };
const positiveCents = { ...cents, minimum: 0 };

/** The last line of defence: MongoDB itself refuses these documents, whatever the code above it does. */
const validators: Record<string, Document> = {
  entries: {
    $jsonSchema: {
      required: ['businessId', 'key', 'lines', 'at'],
      properties: {
        lines: { bsonType: 'array', minItems: 2, items: { required: ['account', 'debit', 'credit'], properties: { debit: positiveCents, credit: positiveCents } } },
      },
    },
    $expr: { $eq: [{ $sum: '$lines.debit' }, { $sum: '$lines.credit' }] },
  },
  accounts: {
    $jsonSchema: { required: ['businessId', 'code', 'balanceCents'], properties: { balanceCents: cents } },
    $or: [{ code: { $nin: ['tank_tax', 'tank_wages', 'tank_free', 'held'] } }, { balanceCents: { $gte: 0 } }],
  },
  invoices: {
    $jsonSchema: { properties: { subtotalCents: positiveCents, taxCents: positiveCents, totalCents: positiveCents, paidCents: positiveCents } },
    $expr: { $and: [{ $eq: ['$totalCents', { $add: ['$subtotalCents', '$taxCents'] }] }, { $lte: ['$paidCents', '$totalCents'] }] },
  },
};

const indexes: Record<string, IndexDescription[]> = {
  businesses: [{ key: { expiresAt: 1 } }],
  members: [{ key: { businessId: 1 } }],
  sessions: [{ key: { businessId: 1 } }, { key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  customers: [{ key: { businessId: 1, name: 1 } }],
  invoices: [
    { key: { businessId: 1, createdAt: -1 } },
    { key: { businessId: 1, number: 1 }, unique: true, partialFilterExpression: { number: { $type: 'string' } } },
    { key: { payToken: 1 }, unique: true, partialFilterExpression: { payToken: { $type: 'string' } } },
  ],
  checkouts: [{ key: { businessId: 1 } }, { key: { invoiceId: 1, status: 1 } }],
  payments: [{ key: { businessId: 1, at: -1 } }, { key: { invoiceId: 1 } }],
  accounts: [{ key: { businessId: 1 } }],
  entries: [{ key: { businessId: 1, key: 1 }, unique: true }, { key: { businessId: 1, at: -1, _id: -1 } }],
  timeEntries: [{ key: { businessId: 1, payRunId: 1, day: 1 } }, { key: { businessId: 1, memberId: 1, day: -1 } }],
  payRuns: [{ key: { businessId: 1, number: 1 }, unique: true }],
  jobs: [{ key: { key: 1 }, unique: true }, { key: { status: 1, runAt: 1 } }, { key: { businessId: 1, createdAt: -1 } }, { key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  notices: [{ key: { businessId: 1, lastAt: -1 } }],
  activity: [{ key: { businessId: 1, at: -1 } }, { key: { businessId: 1, ref: 1, at: -1 } }],
  limits: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
};

/** Safe to run on every start, and only does something when the rules above have changed. */
export async function prepareSchema(db: MongoDb) {
  const meta = db.collection<{ _id: string; version: string }>('meta');
  const version = createHash('sha256').update(JSON.stringify([validators, indexes])).digest('hex');
  if ((await meta.findOne({ _id: 'schema' }))?.version === version) return;
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  await Promise.all(Object.entries(indexes).map(async ([name, specs]) => {
    const validator = validators[name];
    if (!existing.has(name)) await db.createCollection(name, validator ? { validator } : {}).catch((e) => { if (e.codeName !== 'NamespaceExists') throw e; });
    else if (validator) await db.command({ collMod: name, validator });
    await db.collection(name).createIndexes(specs);
  }));
  await meta.updateOne({ _id: 'schema' }, { $set: { version } }, { upsert: true });
}
