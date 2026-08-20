import { useEffect, useState } from 'react';
import { HashRouter, Routes, Route, NavLink } from 'react-router-dom';
import { ToastProvider } from './toast';
import { api, getToken, onUnauthorized } from './api';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Companies from './pages/Companies';
import Discovery from './pages/Discovery';
import EmailPage from './pages/Email';
import Settings from './pages/Settings';
import PostingsDashboard from './features/postings/Dashboard';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'D' },
  { to: '/companies', label: 'Companies', icon: 'C' },
  { to: '/discovery', label: 'Discovery', icon: 'R' },
  { to: '/email', label: 'Email Campaign', icon: 'E' },
  { to: '/dashboard', label: 'Postings', icon: 'P' },
  { to: '/settings', label: 'Settings', icon: 'S' }
];

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!getToken()) {
      setAuthed(false);
      return;
    }
    api
      .authStatus()
      .then(() => !cancelled && setAuthed(true))
      .catch(() => !cancelled && setAuthed(false));
    const off = onUnauthorized(() => setAuthed(false));
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  if (authed === null) {
    return <div className="empty" style={{ height: '100vh' }}>Loading...</div>;
  }
  if (!authed) return <Login />;

  return (
    <ToastProvider>
      <HashRouter>
        <div className="app">
          <aside className="sidebar">
            <div className="logo">
              Intern<span>Radar</span>
            </div>
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                end={n.to === '/'}
              >
                <span>{n.icon}</span>
                {n.label}
              </NavLink>
            ))}
          </aside>
          <div className="content">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/companies" element={<Companies />} />
              <Route path="/discovery" element={<Discovery />} />
              <Route path="/email" element={<EmailPage />} />
              <Route path="/dashboard" element={<PostingsDashboard />} />
              <Route path="/settings" element={<Settings />} />
            </Routes>
          </div>
        </div>
      </HashRouter>
    </ToastProvider>
  );
}
