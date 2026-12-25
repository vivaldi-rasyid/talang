import { useState } from 'react';
import { Link } from 'react-router';
import { useApi, type InvoiceList } from '../api.ts';
import { day, useWords } from '../lang.tsx';
import { Loading, Money, Tag, useTitle } from '../ui.tsx';

const filters = {
  all: () => true,
  waiting: (i) => i.status === 'sent' || i.status === 'part_paid',
  late: (i) => i.overdueDays > 0,
  drafts: (i) => i.status === 'draft',
  paid: (i) => i.status === 'paid',
} satisfies Record<string, (i: InvoiceList['invoices'][number]) => boolean>;

export default function Invoices() {
  const w = useWords().invoices;
  useTitle(w.title);
  const query = useApi<InvoiceList>('/invoices');
  const [filter, setFilter] = useState<keyof typeof filters>('all');
  const [text, setText] = useState('');
  if (!query.data) return <Loading query={query} />;
  const all = query.data.invoices;
  const find = text.trim().toLowerCase();
  const shown = all.filter(filters[filter]).filter((i) => `${i.customer.name} ${i.number ?? ''} ${i.summary}`.toLowerCase().includes(find));
  return (
    <>
      <div className="head"><h1>{w.title}</h1><Link className="btn" to="/app/invoices/new">{w.add}</Link></div>
      <div className="find"><label htmlFor="find">{w.search}</label><input id="find" type="search" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="filters" role="group" aria-label={w.show}>
        {(Object.keys(filters) as (keyof typeof filters)[]).map((f) => <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{w.filters[f]} <span>{all.filter(filters[f]).length}</span></button>)}
      </div>
      {shown.length ? (
        <ul className="rows invoices">{shown.map((i) => (
          <li key={i._id}><Link to={`/app/invoices/${i._id}`}>
            <span className="main">{i.customer.name}<small>{i.number ? `${i.number}, ` : ''}{i.summary}</small></span>
            <span className="soft due">{i.dueOn ? w.due(day(i.dueOn)) : w.notSent}</span>
            <Tag status={i.status} overdueDays={i.overdueDays} />
            <Money cents={i.totalCents} />
          </Link></li>
        ))}</ul>
      ) : <p className="empty">{all.length ? w.noneHere : w.none}</p>}
    </>
  );
}
