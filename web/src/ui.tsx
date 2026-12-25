import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ApiError } from './api.ts';
import { useMoney, useWords } from './lang.tsx';

export const Money = ({ cents }: { cents: number }) => <span className="num">{useMoney().money(cents)}</span>;

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} | Talang`; }, [title]);
}

export function Problem({ error, children }: { error: ApiError | null; children?: ReactNode }) {
  const w = useWords();
  const { money } = useMoney();
  if (!error) return null;
  return <div className="problem" role="alert"><p>{w.errors[error.code]?.(error.details, money) ?? error.message}</p>{children}</div>;
}

export function Loading({ query }: { query: { error: ApiError | null; refetch: () => unknown } }) {
  const w = useWords();
  if (query.error) return <Problem error={query.error}><button className="btn quiet" onClick={() => query.refetch()}>{w.retry}</button></Problem>;
  return <p className="loading" role="status">{w.loading}</p>;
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
  const w = useWords();
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const t = setTimeout(() => setState('idle'), 2500); return () => clearTimeout(t); }, [state]);
  return (
    <button className="btn quiet" onClick={() => navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed'))}>
      <span aria-live="polite">{state === 'done' ? w.copied : state === 'failed' ? w.copyFailed : label}</span>
    </button>
  );
}

export function Tag({ status, overdueDays = 0 }: { status: 'draft' | 'sent' | 'part_paid' | 'paid' | 'void' | 'approved' | 'run_paid'; overdueDays?: number }) {
  const w = useWords();
  if (overdueDays > 0) return <span className="tag late">{w.late(overdueDays)}</span>;
  return <span className={`tag ${status === 'run_paid' ? 'paid' : status}`}>{w.status[status]}</span>;
}
