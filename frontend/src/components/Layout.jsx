// src/components/Layout.jsx: sticky header + page outlet.
import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import { clearPassword, getPassword } from '../services/api.js';

export function Layout() {
  return (
    <div className="app">
      <header className="header">
        <div className="header__inner">
          <NavLink to="/" className="brand">
            <span className="brand__mark"><Icon name="briefcase" size={18} strokeWidth={2.2} /></span>
            Naukri<span className="brand__accent">Bot</span>
          </NavLink>
          <nav className="nav">
            <NavLink to="/" end className="nav__link">Jobs</NavLink>
            <NavLink to="/naukri-login" className="nav__link">Naukri login</NavLink>
            <NavLink to="/status" className="nav__link">Status</NavLink>
            {getPassword() && (
              <button
                type="button"
                className="nav__link nav__button"
                onClick={() => { clearPassword(); window.location.reload(); }}
                title="Forget the password on this browser"
              >
                Log out
              </button>
            )}
          </nav>
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
