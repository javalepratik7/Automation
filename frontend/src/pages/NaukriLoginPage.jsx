// src/pages/NaukriLoginPage.jsx: how the bot signs in to Naukri, and a form to paste a fresh
// nauk_at token from the browser when Naukri blocks the email/password login with a CAPTCHA.
// The backend tests the token against Naukri before saving it, and uses it immediately.
import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { Icon } from '../components/Icon.jsx';

const time = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function NaukriLoginPage() {
  const [auth, setAuth] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { ok, text }

  // Status now, then every 30 s (the token countdown moves, a login back-off may end)
  useEffect(() => {
    const load = () => api.get('/naukri/auth')
      .then((res) => { setAuth(res.data.data); setLoadError(null); })
      .catch((err) => setLoadError(err.message));
    load();
    const id = setInterval(() => { setNow(Date.now()); load(); }, 30_000);
    return () => clearInterval(id);
  }, []);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setResult(null);
    try {
      const res = await api.put('/naukri/auth/token', { token });
      setAuth(res.data.data);
      setNow(Date.now());
      setToken('');
      setResult({ ok: true, text: res.data.message });
    } catch (err) {
      setResult({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const minsLeft = auth?.tokenExpiresAt ? Math.floor((new Date(auth.tokenExpiresAt) - now) / 60000) : null;
  const tokenValid = minsLeft != null && minsLeft > 1;
  const blocked = Boolean(auth?.loginBlockedUntil && new Date(auth.loginBlockedUntil) > now);
  const loginOk = auth?.loginConfigured && !blocked;

  return (
    <div className="login-page">
      <section className="hero">
        <div>
          <p className="hero__eyebrow">Naukri session</p>
          <h1>Naukri login</h1>
          <p className="hero__sub">
            The bot signs in with your email and password. When Naukri asks for a CAPTCHA it can&apos;t,
            so paste a token from your browser here to keep it working.
          </p>
        </div>
      </section>

      {loadError && <div className="alert alert--error"><span>Couldn&apos;t load the login status: {loadError}</span></div>}

      {auth && (
        <div className="auth-grid">
          <div className={`auth-card auth-card--${loginOk ? 'ok' : 'bad'}`}>
            <h3><Icon name="users" size={16} />Email &amp; password login</h3>
            {!auth.loginConfigured ? (
              <p>Not set up (NAUKRI_EMAIL / NAUKRI_PASSWORD missing).</p>
            ) : blocked ? (
              <>
                <p><strong>Paused until {time(auth.loginBlockedUntil)}</strong> after a failed login, so Naukri doesn&apos;t lock the account.</p>
                {auth.lastLoginError && <p className="auth-card__detail">{auth.lastLoginError}</p>}
              </>
            ) : (
              <p><strong>{auth.cachedAuthMethod === 'login' ? 'Signed in' : 'Ready'}</strong>: the bot logs in by itself before each run.</p>
            )}
          </div>

          <div className={`auth-card auth-card--${tokenValid ? 'ok' : 'bad'}`}>
            <h3><Icon name="clock" size={16} />Pasted token (backup)</h3>
            {!auth.tokenSet ? (
              <p>None saved.</p>
            ) : tokenValid ? (
              <p><strong>Valid for {minsLeft} min</strong> (until {time(auth.tokenExpiresAt)}).</p>
            ) : (
              <p><strong>Expired</strong>{auth.tokenExpiresAt ? ` at ${time(auth.tokenExpiresAt)}` : ''}.</p>
            )}
            <p className="auth-card__detail">Naukri tokens last only 1 hour, so this covers a manual run, not the daily schedule.</p>
          </div>
        </div>
      )}

      {auth && !loginOk && !tokenValid && (
        <div className="alert alert--error">
          <span>The bot can&apos;t reach Naukri right now: scheduled runs and Apply will fail until you paste a fresh token.</span>
        </div>
      )}

      <form className="card token-form" onSubmit={save}>
        <h2>Paste a fresh token</h2>
        <ol className="token-steps">
          <li>Open <a href="https://www.naukri.com" target="_blank" rel="noreferrer">naukri.com</a> and log in (solve the CAPTCHA if shown).</li>
          <li>Press <kbd>F12</kbd> → <strong>Application</strong> tab → <strong>Cookies</strong> → <code>https://www.naukri.com</code>.</li>
          <li>Click the <code>nauk_at</code> row and copy its <strong>Value</strong> (a long text starting with <code>eyJ</code>).</li>
          <li>Paste it below. It&apos;s checked with Naukri before it&apos;s saved.</li>
        </ol>
        <textarea
          className="token-input"
          placeholder="eyJhbGciOi..."
          value={token}
          onChange={(e) => setToken(e.target.value)}
          rows={4}
          spellCheck={false}
          required
        />
        {result && <div className={`alert alert--${result.ok ? 'success' : 'error'}`}><span>{result.text}</span></div>}
        {auth?.tokenOverriddenByEnv && (
          <p className="muted">
            Note: this server also has NAUKRI_ACCESS_TOKEN in its .env / environment, which replaces the saved token on the next restart.
          </p>
        )}
        <button type="submit" className="btn btn--primary" disabled={saving || !token.trim()}>
          {saving ? 'Checking with Naukri…' : 'Save & test token'}
        </button>
      </form>
    </div>
  );
}
