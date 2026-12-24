import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Draft } from '../../server/drafts.ts';
import type { invoiceDetail, listCustomers, listInvoices } from '../../server/invoices.ts';
import type { ledgerPage } from '../../server/ledger.ts';
import type { describeMe, overview, status } from '../../server/overview.ts';
import type { publicInvoice } from '../../server/payments.ts';
import type { listRuns, myHours, runDetail } from '../../server/payroll.ts';

// The types come straight from the server's functions. Dates turn into text on the way, and nothing else changes.
type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;
type Answer<F extends (...a: never[]) => Promise<unknown>> = Json<Awaited<ReturnType<F>>>;

export type Me = Answer<typeof describeMe>;
export type Overview = Answer<typeof overview>;
export type InvoiceList = Answer<typeof listInvoices>;
export type InvoiceDetail = Answer<typeof invoiceDetail>;
export type Customers = Answer<typeof listCustomers>;
export type Ledger = Answer<typeof ledgerPage>;
export type Runs = Answer<typeof listRuns>;
export type RunDetail = Answer<typeof runDetail>;
export type MyHours = Answer<typeof myHours>;
export type Status = Answer<typeof status>;
export type PublicInvoice = Answer<typeof publicInvoice>;
export type { Draft };

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, any>;
  constructor(status: number, code: string, message: string, details: Record<string, any> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch {
    throw new ApiError(0, 'offline', 'Talang can’t be reached. Check your connection and try again.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'unexpected', json?.error?.message ?? 'Talang isn’t answering properly. Try again in a minute.', json?.error?.details);
  return json as T;
}

export const useApi = <T>(path: string, options: { refetchInterval?: number; enabled?: boolean } = {}) =>
  useQuery<T, ApiError>({ queryKey: [path], queryFn: () => api<T>(path), ...options });

/** Money touches almost every screen, so after any change all of them are fetched again. */
export function useAction<T, V = void>(run: (v: V) => Promise<T>, onDone?: (result: T, v: V) => void) {
  const queries = useQueryClient();
  return useMutation<T, ApiError, V>({
    mutationFn: run,
    onSuccess: async (result, v) => { onDone?.(result, v); await queries.invalidateQueries(); },
  });
}
export const useMe = () => useApi<Me>('/me');
