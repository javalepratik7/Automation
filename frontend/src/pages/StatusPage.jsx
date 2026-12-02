// src/pages/StatusPage.jsx: checks that frontend → backend → MySQL is wired up.
import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

export function StatusPage() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/health')
      .then((res) => setHealth(res.data.data))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section className="card">
      <h1>Naukri</h1>
      <p className="muted">React + Node + Express + MySQL</p>

      <h2>System status</h2>
      {error && <p className="status down">API unreachable: {error}</p>}
      {!error && !health && <p className="muted">Checking…</p>}
      {health && (
        <ul className="status-list">
          <li>API: <span className="status up">{health.status}</span></li>
          <li>Database: <span className={`status ${health.database}`}>{health.database}</span></li>
          <li>Env: {health.env}</li>
        </ul>
      )}
    </section>
  );
}
