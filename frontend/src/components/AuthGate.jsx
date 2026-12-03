// src/components/AuthGate.jsx: shows a password screen whenever the API answers 401,
// otherwise renders the app. The password is checked by the backend and kept in localStorage.
import { useEffect, useState } from 'react';
import { api, clearPassword, setPassword } from '../services/api.js';
import { Icon } from './Icon.jsx';

export function AuthGate({ children }) {
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const onRequired = () => setLocked(true);
    window.addEventListener('auth:required', onRequired);
    return () => window.removeEventListener('auth:required', onRequired);
  }, []);

  return locked ? <LoginScreen /> : children;
}

function LoginScreen() {
  const [value, setValue] = useState('');
  const [error, setError] = useState(null);
  const [checking, setChecking] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setChecking(true);
    setError(null);
    setPassword(value);
    try {
      await api.get('/naukri/apply/today'); // cheap protected call: is the password right?
      window.location.reload();
    } catch (err) {
      clearPassword();
      setError(err.status === 401 ? 'Wrong password' : err.message);
      setChecking(false);
    }
  };

  return (
    <div className="login">
      <form className="login__card" onSubmit={submit}>
        <span className="brand__mark"><Icon name="briefcase" size={20} strokeWidth={2.2} /></span>
        <h1>Naukri<span className="brand__accent">Bot</span></h1>
        <p>Enter the app password to continue.</p>
        <input
          type="password"
          className="login__input"
          placeholder="Password"
          autoComplete="current-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          required
        />
        {error && <p className="login__error">{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={checking || !value}>
          {checking ? 'Checking…' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}
