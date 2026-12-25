import { Link } from 'react-router';
import { useWords } from '../lang.tsx';
import { useTitle } from '../ui.tsx';

export function NotFound() {
  const w = useWords().notFound;
  useTitle(w.title);
  return <main className="page lone"><h1>{w.h1}</h1><p>{w.text}</p><p><Link className="btn" to="/">{w.home}</Link></p></main>;
}
