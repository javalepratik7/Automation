import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="card">
      <h1>404</h1>
      <p className="muted">This page does not exist.</p>
      <Link to="/">Go home</Link>
    </section>
  );
}
