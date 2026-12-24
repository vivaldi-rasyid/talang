import { useState } from 'react';
import { Link } from 'react-router';
import { useApi, type InvoiceList } from '../api.ts';
import { day, Loading, Money, Tag, useTitle } from '../ui.tsx';

const filters = {
  All: () => true,
  Waiting: (i) => i.status === 'sent' || i.status === 'part_paid',
  Late: (i) => i.overdueDays > 0,
  Drafts: (i) => i.status === 'draft',
  Paid: (i) => i.status === 'paid',
} satisfies Record<string, (i: InvoiceList['invoices'][number]) => boolean>;

export default function Invoices() {
  useTitle('Invoices');
  const query = useApi<InvoiceList>('/invoices');
  const [filter, setFilter] = useState<keyof typeof filters>('All');
  if (!query.data) return <Loading query={query} />;
  const all = query.data.invoices;
  const shown = all.filter(filters[filter]);
  return (
    <>
      <div className="head"><h1>Invoices</h1><Link className="btn" to="/app/invoices/new">New invoice</Link></div>
      <div className="filters" role="group" aria-label="Show">
        {(Object.keys(filters) as (keyof typeof filters)[]).map((f) => <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f} <span>{all.filter(filters[f]).length}</span></button>)}
      </div>
      {shown.length ? (
        <ul className="rows invoices">{shown.map((i) => (
          <li key={i._id}><Link to={`/app/invoices/${i._id}`}>
            <span className="main">{i.customer.name}<small>{i.number ? `${i.number}, ` : ''}{i.summary}</small></span>
            <span className="soft due">{i.dueOn ? `Due ${day(i.dueOn)}` : 'Not sent'}</span>
            <Tag status={i.status} overdueDays={i.overdueDays} />
            <Money cents={i.totalCents} />
          </Link></li>
        ))}</ul>
      ) : <p className="empty">{filter === 'All' ? 'No invoices yet. Write your first one.' : 'Nothing here right now.'}</p>}
    </>
  );
}
