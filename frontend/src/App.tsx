import { useEffect, useState, useSyncExternalStore } from 'react';
import { Compass, LogOut, LayoutDashboard, Ticket } from 'lucide-react';
import { readSession, saveSession, type Session } from './api';
import { Auth, Logo } from './Auth';
import { Discover } from './Discover';
import { Bookings } from './Bookings';
import { Admin } from './Admin';

function listen(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function App() {
  const route = useSyncExternalStore(listen, () => location.hash.slice(2));
  const [session, setSession] = useState(() => readSession());
  const [notice, setNotice] = useState('');
  const admin = session?.role === 'ADMIN';
  const page =
    route === 'bookings' || (route === 'admin' && admin) ? route : 'events';

  function logout(expired = false) {
    saveSession(null);
    setSession(null);
    setNotice(expired ? 'Your session expired. Please sign in again.' : '');
    location.hash = '/login';
  }

  useEffect(() => {
    if (!session) {
      saveSession(null);
      return;
    }
    const expire = () => logout(true);
    const timer = window.setTimeout(expire, session.expires - Date.now());
    window.addEventListener('eventora:expired', expire);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('eventora:expired', expire);
    };
  }, [session]);

  function login(next: Session) {
    saveSession(next);
    setSession(next);
    setNotice('');
    location.hash = '/events';
  }
  if (!session)
    return (
      <Auth
        key={route}
        register={route === 'register'}
        onLogin={login}
        notice={notice}
        onRegistered={() => {
          setNotice('Account created. Sign in to start exploring.');
          location.hash = '/login';
        }}
      />
    );

  return (
    <>
      <header className="top">
        <div className="wrap top-inner">
          <a href="#/events">
            <Logo />
          </a>
          <nav aria-label="Main">
            <a
              href="#/events"
              aria-current={page === 'events' ? 'page' : undefined}
            >
              <Compass />
              Discover
            </a>
            <a
              href="#/bookings"
              aria-current={page === 'bookings' ? 'page' : undefined}
            >
              <Ticket />
              My bookings
            </a>
            {admin && (
              <a
                href="#/admin"
                aria-current={page === 'admin' ? 'page' : undefined}
              >
                <LayoutDashboard />
                Manage events
              </a>
            )}
          </nav>
          <div className="account">
            <span>{admin ? 'Admin' : 'User'}</span>
            <button
              className="plain"
              onClick={() => logout()}
              aria-label="Log out"
              title="Log out"
            >
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {page === 'bookings' ? (
          <Bookings />
        ) : page === 'admin' ? (
          <Admin />
        ) : (
          <Discover />
        )}
      </main>
    </>
  );
}
