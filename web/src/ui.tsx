import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { formatMoney } from '../../shared/money.ts';
import type { ApiError } from './api.ts';

export const Money = ({ cents }: { cents: number }) => <span className="num">{formatMoney(cents)}</span>;

const dayFormat = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const day = (d: string | null) => (d ? dayFormat.format(new Date(d)) : '');
const timeFormat = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const when = (iso: string) => timeFormat.format(new Date(iso));
export const hours = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
/** "Sent invoice T-1031" as the end of a sentence, with a number that doesn’t break over two lines. */
export const did = (text: string) => (text.charAt(0).toLowerCase() + text.slice(1)).replace(/T-(?=\d)/g, 'T\u2011');
export const quantity = (hundredths: number) => String(hundredths / 100);
export const percent = (bp: number) => `${bp / 100}%`;
export const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} | Talang`; }, [title]);
}

export const Problem = ({ error, children }: { error: ApiError | null; children?: ReactNode }) =>
  error ? <div className="problem" role="alert"><p>{error.message}</p>{children}</div> : null;

export function Loading({ query }: { query: { error: ApiError | null; refetch: () => unknown } }) {
  if (query.error) return <Problem error={query.error}><button className="btn quiet" onClick={() => query.refetch()}>Try again</button></Problem>;
  return <p className="loading" role="status">Loading</p>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | undefined; children: (id: string, describedBy: string | undefined) => ReactNode }) {
  const id = useId();
  const extra = hint || error ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, extra)}
      {(hint || error) && <p id={extra} className={error ? 'hint bad' : 'hint'}>{error ?? hint}</p>}
    </div>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="dialog-body">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const t = setTimeout(() => setState('idle'), 2500); return () => clearTimeout(t); }, [state]);
  return (
    <button className="btn quiet" onClick={() => navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed'))}>
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Couldn’t copy' : label}</span>
    </button>
  );
}

const statusWords = { draft: 'Draft', sent: 'Waiting', part_paid: 'Part paid', paid: 'Paid', void: 'Voided', approved: 'Approved' } as const;
export function Tag({ status, overdueDays = 0 }: { status: keyof typeof statusWords; overdueDays?: number }) {
  if (overdueDays > 0) return <span className="tag late">{overdueDays} {overdueDays === 1 ? 'day' : 'days'} late</span>;
  return <span className={`tag ${status}`}>{statusWords[status]}</span>;
}
