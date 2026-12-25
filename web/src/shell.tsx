import { useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { can, type Permission } from '../../shared/roles.ts';
import { api, useAction, useMe, type Me } from './api.ts';
import { CurrencyOf, LangSwitch, useWords } from './lang.tsx';
import { Loading, Problem } from './ui.tsx';
import type { Words } from './words/id.ts';

export const Logo = ({ to = '/' }: { to?: string }) => (
  <Link to={to} className="logo">
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M2 1h6v23h2v6H7a5 5 0 0 1-5-5z" fill="currentColor" /><path d="M10 4h9v6h-9z" className="tax" /><path d="M10 14h13v6H10z" className="wages" /><path d="M10 24h20v6H10z" className="free" /></svg>
    Talang
  </Link>
);

/** The main pipe. It runs along the top of every page, and on the overview a branch comes down from it. */
export const TopBar = () => <header className="main-pipe"><div className="page main-in"><Logo /><LangSwitch /></div></header>;

export function Footer() {
  const w = useWords();
  return (
    <footer className="page foot">
      <div>
        <p className="maker">{w.footer.maker} <a href="https://www.linkedin.com/in/mvivaldirasyid/">vivaldi-rasyid</a></p>
        <p className="foot-links"><Link to="/api-reference">{w.footer.api}</Link></p>
      </div>
      <p className="fine">{w.footer.fine}</p>
    </footer>
  );
}

const pages: { to: string; name: keyof Words['shell']['nav']; needs: Permission }[] = [
  { to: '/app', name: 'overview', needs: 'overview.read' },
  { to: '/app/hours', name: 'hours', needs: 'hours.own' },
  { to: '/app/invoices', name: 'invoices', needs: 'invoices.read' },
  { to: '/app/pay', name: 'pay', needs: 'payroll.read' },
  { to: '/app/books', name: 'books', needs: 'ledger.read' },
  { to: '/app/status', name: 'status', needs: 'status.read' },
  { to: '/app/settings', name: 'settings', needs: 'settings.write' },
];
const homeOf = (me: Me) => (me.role === 'crew' ? '/app/hours' : '/app');

export function Shell() {
  const w = useWords();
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
  const links = mine.map((p) => <NavLink key={p.to} to={p.to} end={p.to === '/app'}>{w.shell.nav[p.name]}</NavLink>);

  return (
    <CurrencyOf value={me.data.business.currency}>
      <a href="#main" className="skip">{w.skip}</a>
      <div className="demo-bar"><div className="page">
        <p>{w.shell.demo(me.data.business.name)}</p>
        <label>{w.shell.as}{' '}
          <select value={me.data.memberId} disabled={viewAs.isPending} onChange={(e) => viewAs.mutate(e.target.value)}>
            {me.data.members.map((m) => <option key={m._id} value={m._id}>{m.job}: {m.name}</option>)}
          </select>
        </label>
        <LangSwitch />
        <button className="link" onClick={() => leave.mutate()}>{w.shell.leave}</button>
      </div></div>
      <header className="main-pipe">
        <div className="page main-in">
          <Logo to={homeOf(me.data)} />
          <nav aria-label={w.mainNav} className="wide-nav">{links}</nav>
          <details className="menu" ref={menu}
            onKeyDown={(e) => { if (e.key === 'Escape') { menu.current?.removeAttribute('open'); menu.current?.querySelector('summary')?.focus(); } }}>
            <summary>{w.menu}</summary><nav aria-label={w.mainNav}>{links}</nav>
          </details>
        </div>
      </header>
      <main id="main" className="page" tabIndex={-1}>
        <Problem error={viewAs.error ?? leave.error} />
        <Suspense fallback={<p className="loading" role="status">{w.loading}</p>}><Outlet key={me.data.memberId} /></Suspense>
      </main>
      <Footer />
    </CurrencyOf>
  );
}
