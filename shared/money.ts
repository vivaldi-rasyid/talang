// All money is whole cents. Quantities are whole hundredths (2.5 hours = 250), rates are basis points (10% = 1000).

export const MAX_CENTS = 1_000_000_000;

/** Rounds half away from zero, so 0.5 cents never disappears. */
export function divRound(n: number, by: number): number {
  const q = Math.floor(Math.abs(n) / by);
  const r = Math.abs(n) % by;
  return Math.sign(n) * (r * 2 >= by ? q + 1 : q);
}

export const lineTotal = (line: { qty: number; unitCents: number }) => divRound(line.qty * line.unitCents, 100);

export function invoiceTotals(lines: { qty: number; unitCents: number }[], taxRateBp: number) {
  const subtotalCents = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const taxCents = divRound(subtotalCents * taxRateBp, 10_000);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

export type Split = { tax: number; wages: number; free: number };

/** How much of the first `paidCents` paid on an invoice is tax. */
export const taxWithin = (i: { totalCents: number; taxCents: number }, paidCents: number) =>
  i.totalCents <= 0 ? 0 : Number((BigInt(i.taxCents) * BigInt(paidCents) * 2n + BigInt(i.totalCents)) / (BigInt(i.totalCents) * 2n));

/**
 * Decides where a payment goes. The tax part is worked out from the running total, not from this payment alone,
 * so any number of part payments adds up to exactly the tax on the invoice.
 */
export function splitPayment(p: {
  totalCents: number; taxCents: number; paidBeforeCents: number; amountCents: number; wagesShareBp: number;
}): Split {
  if (p.totalCents <= 0) return { tax: 0, wages: 0, free: p.amountCents };
  const tax = taxWithin(p, p.paidBeforeCents + p.amountCents) - taxWithin(p, p.paidBeforeCents);
  const wages = divRound((p.amountCents - tax) * p.wagesShareBp, 10_000);
  return { tax, wages, free: p.amountCents - tax - wages };
}

export function payFor(minutes: number, rateCents: number, withholdingBp: number) {
  const grossCents = divRound(minutes * rateCents, 60);
  const withheldCents = divRound(grossCents * withholdingBp, 10_000);
  return { grossCents, withheldCents, netCents: grossCents - withheldCents };
}

export function formatMoney(cents: number, currency = 'AUD'): string {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(cents / 100);
}

/** Reads "1,234.5" as 123450. Returns null for anything that isn't a plain amount with at most two decimals. */
export function parseMoney(text: string): number | null {
  const m = /^\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!m) return null;
  const cents = Number(m[1]!.replaceAll(',', '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents <= MAX_CENTS ? cents : null;
}
