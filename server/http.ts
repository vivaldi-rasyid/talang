import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { can, type Permission } from '../shared/roles.ts';
import type { Actor } from './actor.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { AppError } from './errors.ts';
import type { Log } from './log.ts';

export type Services = { db: Db; config: Config; log: Log };

/** `public` needs no login, `member` any login, and a permission a role that has it. There is no default on purpose. */
export type Access = 'public' | 'member' | Permission;

type Context<A extends Access, B> = Services & {
  req: Request; res: Response; body: B; params: Record<string, string>;
  actor: A extends 'public' ? Actor | null : Actor;
};
export type Route = {
  method: 'get' | 'post' | 'put' | 'delete'; path: string; access: Access; summary: string; body: z.ZodType | undefined;
  handle: (c: Context<Access, unknown>) => Promise<unknown>;
};

/** Every endpoint is declared through here. The API reference and the access tests read the same list, so neither can fall behind. */
export function route<const A extends Access, S extends z.ZodType = z.ZodUndefined>(r: {
  method: Route['method']; path: string; access: A; summary: string; body?: S; handle: (c: Context<A, z.output<S>>) => Promise<unknown>;
}): Route {
  return { ...r, body: r.body, handle: r.handle as unknown as Route['handle'] };
}

export const COOKIE = 'talang_session';
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieToken = (req: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{20,})`).exec(req.headers.cookie ?? '')?.[1];

/** Only the hash is stored, so a copy of the database can't be used to log in. */
export async function startSession({ db, config }: Services, res: Response, s: { businessId: string; memberId: string; expiresAt: Date }) {
  const token = randomBytes(32).toString('base64url');
  await db.sessions.insertOne({ _id: hash(token), ...s });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/', expires: s.expiresAt });
}
export async function endSession({ db }: Services, req: Request, res: Response) {
  const token = cookieToken(req);
  if (token) await db.sessions.deleteOne({ _id: hash(token) });
  res.clearCookie(COOKIE, { path: '/' });
}

async function whoIs(db: Db, req: Request): Promise<Actor | null> {
  const token = cookieToken(req);
  if (!token) return null;
  const session = await db.sessions.findOne({ _id: hash(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const [business, member] = await Promise.all([
    db.businesses.findOne({ _id: session.businessId }),
    db.members.findOne({ _id: session.memberId, businessId: session.businessId }),
  ]);
  return business && member ? { businessId: business._id, memberId: member._id, name: member.name, role: member.role, business } : null;
}

/** Counted in the database, so the limit holds across restarts and several servers. */
export async function limit({ db }: Services, name: string, who: string, max: number, seconds: number) {
  const slot = Math.floor(Date.now() / (seconds * 1000));
  const _id = `${name}:${hash(who).slice(0, 24)}:${slot}`;
  const row = await db.limits.findOneAndUpdate({ _id }, { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date((slot + 2) * seconds * 1000) } }, { upsert: true, returnDocument: 'after' });
  if (row && row.n > max) throw new AppError(429, 'slow_down', 'That’s a lot of requests. Wait a little and try again.');
}

export function mount(router: Router, services: Services, routes: Route[]) {
  for (const r of routes) {
    router[r.method](r.path, async (req: Request, res: Response) => {
      const actor = await whoIs(services.db, req);
      if (r.access !== 'public') {
        if (!actor) throw new AppError(401, 'signed_out', 'Open the demo first.');
        if (r.access !== 'member' && !can(actor.role, r.access)) throw new AppError(403, 'not_allowed', `This isn’t available to the ${actor.role}.`);
      }
      const body = r.body ? r.body.parse(req.body ?? {}) : undefined;
      const result = await r.handle({ ...services, req, res, actor: actor as Actor, body, params: req.params as Record<string, string> });
      if (!res.headersSent) res.json(result ?? { ok: true });
    });
  }
}

/** Browsers say where a request comes from. Another site's page can't make a visitor's browser change anything here. */
export const sameOriginOnly = (config: Config) => (req: Request, _res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (!['GET', 'HEAD'].includes(req.method) && origin && origin !== new URL(config.publicUrl).origin) throw new AppError(403, 'wrong_origin', 'This request came from another site.');
  next();
};

export const requestLog = (log: Log) => (req: Request, res: Response, next: NextFunction) => {
  const id = randomUUID();
  const start = performance.now();
  res.locals.requestId = id;
  res.setHeader('x-request-id', id);
  // Taken now: while a router is handling the request, `req.path` is only the part after that router's own path.
  const full = req.originalUrl.split('?')[0]!;
  res.on('finish', () => {
    if (full === '/healthz' || full.startsWith('/assets/')) return;
    // The path of a customer's page contains its secret, so that part is cut out.
    const path = full.replace(/^((?:\/api\/public\/invoices|\/pay)\/)[^/]+/, '$1…');
    log(res.statusCode >= 500 ? 'error' : 'info', 'request', { id, method: req.method, path, status: res.statusCode, ms: Math.round(performance.now() - start) });
  });
  next();
};

export const errorHandler = (log: Log) => (e: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return void res.end();
  if (e instanceof AppError) {
    if (e.status >= 500) log('error', e.message, { id: res.locals.requestId, ...e.details });
    return void res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.status < 500 ? e.details : undefined } });
  }
  if (e instanceof z.ZodError) {
    const fields = e.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return void res.status(400).json({ error: { code: 'invalid', message: fields[0]?.message ?? 'Something in the form isn’t right.', details: { fields } } });
  }
  const status = (e as { status?: number }).status;
  if (status && status >= 400 && status < 500) return void res.status(status).json({ error: { code: 'bad_request', message: 'The request couldn’t be read.' } });
  log('error', 'unexpected error', { id: res.locals.requestId, error: e instanceof Error ? e.stack : String(e) });
  res.status(500).json({ error: { code: 'unexpected', message: `Something broke on our side. Reference: ${res.locals.requestId}` } });
};
