import { useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  ArrowRight,
  Ticket,
  Mail,
  LockKeyhole,
  UserRound,
} from 'lucide-react';
import { api, message, readSession, type Session } from './api';

export function Logo() {
  return (
    <span className="logo">
      <span>
        <Ticket />
      </span>
      Eventora
    </span>
  );
}

type Props = {
  register: boolean;
  notice: string;
  onLogin: (session: Session) => void;
  onRegistered: () => void;
};
export function Auth({ register, onLogin, onRegistered, notice }: Props) {
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email')).trim();
    const password = String(data.get('password'));
    if (register && !name) return setError('Enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return setError('Enter a valid email address.');
    if (!password.trim() || (register && password.length < 8))
      return setError(
        register
          ? 'Use at least 8 characters for your password.'
          : 'Enter your password.',
      );
    setError('');
    setBusy(true);
    try {
      if (register) {
        await api('/auth/register', {
          method: 'POST',
          body: { name, email, password },
        });
        onRegistered();
      } else {
        const { token } = await api<{ token: string }>('/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        const next = readSession(token);
        if (!next) return setError('Sign-in failed. Please try again.');
        onLogin(next);
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <section className="auth-form">
        <Logo />
        <form noValidate onSubmit={submit} className="stack">
          <div>
            <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
            <p>
              {register
                ? 'Discover local events and keep your tickets together.'
                : 'Sign in to find events and manage your bookings.'}
            </p>
          </div>
          {notice && !register && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {register && (
            <label>
              Full name
              <span className="field">
                <UserRound />
                <input
                  name="name"
                  autoComplete="name"
                  placeholder="Your name"
                  required
                />
              </span>
            </label>
          )}
          <label>
            Email address
            <span className="field">
              <Mail />
              <input
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </span>
          </label>
          <div>
            <label htmlFor="password">Password</label>
            <div className="field">
              <LockKeyhole />
              <input
                id="password"
                type={visible ? 'text' : 'password'}
                name="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder={
                  register ? 'At least 8 characters' : 'Enter your password'
                }
                required
              />
              <button
                type="button"
                className="plain"
                aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
            <ArrowRight />
          </button>
          <p className="text-center">
            {register ? 'Already registered?' : 'New to Eventora?'}{' '}
            <a href={register ? '#/login' : '#/register'}>
              {register ? 'Sign in' : 'Create account'}
            </a>
          </p>
        </form>
      </section>
      <aside className="poster" aria-hidden="true">
        <h2>
          Good times
          <br />
          start here.
        </h2>
      </aside>
    </main>
  );
}
