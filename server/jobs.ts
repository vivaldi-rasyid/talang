import type { Config } from './config.ts';
import { newId, type Db } from './db.ts';
import { conflict, notFound } from './errors.ts';
import type { Log } from './log.ts';
import type { Job, JobKind } from './types.ts';

/** Finished, or "run me again at this time". Throwing means it failed and should be tried again. */
export type JobResult = { done: true } | { again: Date };
export type Handlers = Record<JobKind, (job: Job) => Promise<JobResult>>;

export const MAX_ATTEMPTS = 5;
const LEASE_MS = 60_000;
const KEEP_MS = 7 * 86_400_000;
const backoff = (attempts: number) => Math.min(10 * 60_000, 5_000 * 3 ** (attempts - 1));

/** `key` makes a job unique, so asking for the same work twice queues it once. */
export async function addJob(db: Db, job: { key: string; kind: JobKind; businessId: string | null; ref: string; runAt?: Date }) {
  const { key, ...rest } = job;
  await db.jobs.updateOne({ key }, { $setOnInsert: {
    _id: newId('job'), runAt: new Date(), ...rest, status: 'waiting', attempts: 0, lease: null, leaseUntil: null, lastError: null, createdAt: new Date(), finishedAt: null, expiresAt: null,
  } }, { upsert: true });
}

/**
 * Takes one due job. Several workers can run at once: each job is leased to one of them, and if that worker dies the
 * lease runs out and another takes over. A job can therefore run twice, which is why every handler is safe to repeat.
 */
async function claim(db: Db, now: Date): Promise<Job | null> {
  return db.jobs.findOneAndUpdate(
    { $or: [{ status: 'waiting', runAt: { $lte: now } }, { status: 'running', leaseUntil: { $lte: now } }] },
    { $set: { status: 'running', lease: newId('lease'), leaseUntil: new Date(now.getTime() + LEASE_MS) }, $inc: { attempts: 1 } },
    { sort: { runAt: 1 }, returnDocument: 'after' },
  );
}

export async function runDueJobs(db: Db, handlers: Handlers, log: Log, now = () => new Date(), limit = 25): Promise<number> {
  let ran = 0;
  for (; ran < limit; ran++) {
    const job = await claim(db, now());
    if (!job) break;
    // Only the holder of the lease may write the result.
    const finish = (set: Partial<Job>) => db.jobs.updateOne({ _id: job._id, lease: job.lease }, { $set: { lease: null, leaseUntil: null, ...set } });
    try {
      if (job.attempts > MAX_ATTEMPTS) throw new Error(job.lastError ?? 'The worker stopped before finishing');
      const result = await handlers[job.kind](job);
      if ('again' in result) await finish({ status: 'waiting', attempts: 0, runAt: result.again, lastError: null });
      else await finish({ status: 'done', finishedAt: now(), expiresAt: new Date(now().getTime() + KEEP_MS), lastError: null });
    } catch (e) {
      const lastError = e instanceof Error ? e.message : String(e);
      const dead = job.attempts >= MAX_ATTEMPTS;
      log(dead ? 'error' : 'warn', 'job failed', { job: job._id, kind: job.kind, attempt: job.attempts, dead, error: lastError });
      await finish(dead ? { status: 'dead', finishedAt: now(), lastError } : { status: 'waiting', runAt: new Date(now().getTime() + backoff(job.attempts)), lastError });
    }
  }
  return ran;
}

export async function retryJob(db: Db, businessId: string, id: string) {
  const { matchedCount } = await db.jobs.updateOne({ _id: id, businessId, status: 'dead' }, { $set: { status: 'waiting', attempts: 0, runAt: new Date(), finishedAt: null } });
  if (matchedCount) return { id };
  if (await db.jobs.findOne({ _id: id, businessId })) throw conflict('not_dead', 'This task isn’t stopped, so there is nothing to retry.');
  throw notFound('Task');
}

export function startWorker(db: Db, handlers: Handlers, config: Config, log: Log) {
  if (!config.worker) return async () => {};
  let stopped = false;
  let current: Promise<unknown> = Promise.resolve();
  let timer: NodeJS.Timeout;
  const loop = async () => {
    current = runDueJobs(db, handlers, log).catch((e) => log('error', 'worker failed', { error: String(e) }));
    await current;
    if (!stopped) timer = setTimeout(loop, 2000);
  };
  timer = setTimeout(loop, 500);
  return async () => { stopped = true; clearTimeout(timer); await current; };
}
