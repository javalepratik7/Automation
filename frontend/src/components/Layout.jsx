// src/components/Layout.jsx: sticky header + page outlet.
import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from './Icon.jsx';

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
            <NavLink to="/status" className="nav__link">Status</NavLink>
          </nav>
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
