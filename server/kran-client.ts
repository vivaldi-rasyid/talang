import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Config } from './config.ts';

// Everything Talang knows about its payment service. Swapping in a real one means rewriting this file and its webhook format.

const remoteCheckout = z.object({
  id: z.string(), url: z.string(), status: z.enum(['open', 'paid', 'declined', 'expired']),
  amountCents: z.int(), currency: z.string(), paymentId: z.string().nullable(),
});

async function call(config: Config, path: string, init: RequestInit = {}) {
  const res = await fetch(config.kran.url + path, {
    ...init, signal: AbortSignal.timeout(8000), redirect: 'error',
    headers: { authorization: `Bearer ${config.kran.key}`, 'content-type': 'application/json', ...init.headers },
  });
  if (!res.ok) throw new Error(`Payment service answered ${res.status}`);
  return res.json();
}

export const createCheckout = async (config: Config, input: { reference: string; amountCents: number; currency: string; description: string; returnUrl: string }) =>
  remoteCheckout.parse(await call(config, '/v1/checkouts', { method: 'POST', body: JSON.stringify(input), headers: { 'idempotency-key': input.reference } }));

export const getCheckout = async (config: Config, id: string) => remoteCheckout.parse(await call(config, `/v1/checkouts/${encodeURIComponent(id)}`));

export const pingKran = async (config: Config) => (await fetch(`${config.kran.url}/healthz`, { signal: AbortSignal.timeout(4000) })).ok;

export const noticeBody = z.object({
  id: z.string().max(100), type: z.literal('payment.succeeded'),
  data: z.object({ paymentId: z.string().max(100), reference: z.string().max(100), amountCents: z.int().positive(), currency: z.string().length(3) }),
});

/** The signature covers the time as well, so a notice copied off the wire can't be replayed later. */
export function validSignature(secret: string, header: string | undefined, raw: Buffer, now = Date.now()): boolean {
  const m = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header ?? '');
  if (!m || Math.abs(now / 1000 - Number(m[1])) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${m[1]}.`).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(m[2]!, 'hex'));
}
