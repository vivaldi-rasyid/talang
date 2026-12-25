import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useWords } from '../lang.tsx';
import { Footer, TopBar } from '../shell.tsx';
import { Loading, useTitle } from '../ui.tsx';

type Spec = { paths: Record<string, Record<string, { summary: string; 'x-access': string; requestBody?: { content: { 'application/json': { schema: unknown } } } }>> };

export default function Reference() {
  const w = useWords().reference;
  useTitle(w.title);
  const query = useApi<Spec>('/openapi.json');
  return (
    <>
      <TopBar />
      <main className="page">
        <p><Link className="back" to="/">{w.start}</Link></p>
        <h1>{w.title}</h1>
        <p className="lede">{w.lede} <a href="/api/openapi.json">{w.also}</a></p>
        {query.data ? <ul className="entries api" lang="en">{Object.entries(query.data.paths).flatMap(([path, methods]) => Object.entries(methods).map(([method, op]) => {
          const schema = op.requestBody?.content['application/json'].schema;
          const row = <><span className="main"><code>{method.toUpperCase()} {path}</code><small>{op.summary}</small></span><span className="soft">{op['x-access']}</span></>;
          return <li key={method + path}>{schema ? <details><summary>{row}</summary><pre tabIndex={0}>{JSON.stringify(schema, (k, v) => (k === '$schema' ? undefined : v), 2)}</pre></details> : <div className="flat">{row}</div>}</li>;
        }))}</ul> : <Loading query={query} />}
      </main>
      <Footer />
    </>
  );
}
