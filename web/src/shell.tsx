import { useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { can, type Permission } from '../../shared/roles.ts';
import { api, useAction, useMe, type Me } from './api.ts';
import { Loading, Problem } from './ui.tsx';

export const Logo = ({ to = '/' }: { to?: string }) => (
  <Link to={to} className="logo">
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M2 12 16 2l14 10z" fill="currentColor" /><path d="M3 13h26v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" className="zinc" /><path d="M8 20h3v9H8zM14.500 20h3v6h-3zM21 20h3v10h-3z" className="drip" /></svg>
    Talang
  </Link>
);

const pages: { to: string; name: string; needs: Permission }[] = [
  { to: '/app', name: 'Overview', needs: 'overview.read' },
  { to: '/app/hours', name: 'Hours and pay', needs: 'hours.own' },
  { to: '/app/invoices', name: 'Invoices', needs: 'invoices.read' },
  { to: '/app/pay', name: 'Crew pay', needs: 'payroll.read' },
  { to: '/app/books', name: 'Books', needs: 'ledger.read' },
  { to: '/app/status', name: 'Status', needs: 'status.read' },
  { to: '/app/settings', name: 'Settings', needs: 'settings.write' },
];
const homeOf = (me: Me) => (me.role === 'crew' ? '/app/hours' : '/app');

export function Shell() {
  const me = useMe();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { menu.current?.removeAttribute('open'); window.scrollTo(0, 0); }, [pathname]);
  // Another person sees other data, so everything loaded so far is thrown away. If they can't open this page, they are sent to one they can.
  const viewAs = useAction((memberId: string) => api('/me/view-as', 'POST', { memberId }),
    () => queries.removeQueries({ predicate: (q) => q.queryKey[0] !== '/me' }));
  const leave = useAction(() => api('/me', 'DELETE'), () => { navigate('/'); queries.clear(); });

  if (me.error?.status === 401) return <Navigate to="/" replace />;
  if (!me.data) return <div className="page"><Loading query={me} /></div>;
  const mine = pages.filter((p) => can(me.data.role, p.needs));
  const here = pages.findLast((p) => pathname === p.to || pathname.startsWith(`${p.to}/`));
  if (here && !can(me.data.role, here.needs)) return <Navigate to={homeOf(me.data)} replace />;
  const links = mine.map((p) => <NavLink key={p.to} to={p.to} end={p.to === '/app'}>{p.name}</NavLink>);

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="roof">
        <div className="page roof-in">
          <Logo to={homeOf(me.data)} />
          <nav aria-label="Main" className="wide-nav">{links}</nav>
          <details className="menu" ref={menu}><summary>Menu</summary><nav aria-label="Main">{links}</nav></details>
        </div>
      </header>
      <div className="tiles" aria-hidden="true" />
      <div className="page demo-bar">
        <p>{me.data.business.name}, an invented business</p>
        <label>View as{' '}
          <select value={me.data.memberId} disabled={viewAs.isPending} onChange={(e) => viewAs.mutate(e.target.value)}>
            {me.data.members.map((m) => <option key={m._id} value={m._id}>{m.name}, {m.job.toLowerCase()}</option>)}
          </select>
        </label>
        <button className="link" onClick={() => leave.mutate()}>Leave demo</button>
      </div>
      <main id="main" className="page" tabIndex={-1}>
        <Problem error={viewAs.error ?? leave.error} />
        <Suspense fallback={<p className="loading" role="status">Loading</p>}><Outlet key={me.data.memberId} /></Suspense>
      </main>
    </>
  );
}
