import { Link } from 'react-router';
import { useTitle } from '../ui.tsx';

export function NotFound() {
  useTitle('Page not found');
  return <main className="page lone"><h1>There’s no page here</h1><p>The address may be mistyped, or the demo it belonged to has expired.</p><p><Link className="btn" to="/">Go to the start</Link></p></main>;
}
