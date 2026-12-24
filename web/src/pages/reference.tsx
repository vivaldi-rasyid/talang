import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { Logo } from '../shell.tsx';
import { Loading, useTitle } from '../ui.tsx';

type Spec = { paths: Record<string, Record<string, { summary: string; 'x-access': string; requestBody?: { content: { 'application/json': { schema: unknown } } } }>> };

export default function Reference() {
  useTitle('API reference');
  const query = useApi<Spec>('/openapi.json');
  return (
    <>
      <header className="roof"><div className="page roof-in"><Logo /><nav className="wide-nav always" aria-label="Main"><Link to="/">Start</Link></nav></div></header>
      <div className="tiles" aria-hidden="true" />
      <main className="page">
        <h1>API reference</h1>
        <p className="lede">Made from the same list the server runs on. Money is in whole cents, quantities in hundredths and rates in hundredths of a percent. Also available <a href="/api/openapi.json">in OpenAPI format</a>.</p>
        {query.data ? <ul className="entries api">{Object.entries(query.data.paths).flatMap(([path, methods]) => Object.entries(methods).map(([method, op]) => {
          const schema = op.requestBody?.content['application/json'].schema;
          const row = <><span className="main"><code>{method.toUpperCase()} {path}</code><small>{op.summary}</small></span><span className="soft">{op['x-access']}</span></>;
          return <li key={method + path}>{schema ? <details><summary>{row}</summary><pre tabIndex={0}>{JSON.stringify(schema, (k, v) => (k === '$schema' ? undefined : v), 2)}</pre></details> : <div className="flat">{row}</div>}</li>;
        }))}</ul> : <Loading query={query} />}
      </main>
    </>
  );
}
