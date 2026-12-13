import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { App } from '../App';
import { api, session, visit, reply } from './browser';

describe('Eventora access', () => {
  it('protects booking history and rejects expired sessions before fetching data', () => {
    visit('bookings', session('USER', -10));
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /welcome back/i }),
    ).toBeVisible();
    expect(api).not.toHaveBeenCalled();
  });
  it('validates the login form, toggles visibility and preserves password whitespace', async () => {
    const user = userEvent.setup();
    api.mockResolvedValueOnce(reply({ token: session() }));
    render(<App />);
    const login = screen.getByRole('button', { name: /sign in/i });
    await user.click(login);
    expect(screen.getByRole('alert')).toHaveTextContent(/email/i);
    expect(api).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/email/i), 'reader@example.com');
    const input = screen.getByLabelText(/^password$/i);
    await user.type(input, '  reader pass  ');
    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(input).toHaveAttribute('type', 'text');
    await user.click(login);
    await waitFor(() => expect(api.mock.calls[0]?.[0]).toBe('/api/auth/login'));
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({
      email: 'reader@example.com',
      password: '  reader pass  ',
    });
    await user.click(await screen.findByRole('button', { name: /log out/i }));
    expect(sessionStorage.getItem('eventora.token')).toBeNull();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeVisible();
  });
  it('rejects a short password and registers without a role override', async () => {
    const user = userEvent.setup();
    visit('register');
    api.mockResolvedValueOnce(reply({ user: { role: 'USER' } }, 201));
    render(<App />);
    await user.type(screen.getByLabelText(/full name/i), 'Anu');
    await user.type(screen.getByLabelText(/email/i), 'anu@example.com');
    const password = screen.getByLabelText(/^password$/i);
    await user.type(password, 'short');
    const submit = screen.getByRole('button', { name: /create account/i });
    await user.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent(/8/);
    expect(api).not.toHaveBeenCalled();
    await user.type(password, ' and long');
    await user.click(submit);
    expect(api.mock.calls[0][0]).toBe('/api/auth/register');
    expect(
      Object.keys(JSON.parse(String(api.mock.calls[0][1]?.body))).sort(),
    ).toEqual(['email', 'name', 'password']);
    expect(
      await screen.findByRole('button', { name: /sign in/i }),
    ).toBeVisible();
  });
  it('keeps ordinary users out of management even via a direct link', () => {
    visit('admin', session());
    render(<App />);
    expect(screen.getByRole('link', { name: /my bookings/i })).toBeVisible();
    expect(screen.queryByRole('link', { name: /manage events/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /create event/i })).toBeNull();
  });
  it('offers the management route to administrators', () => {
    visit('events', session('ADMIN'));
    render(<App />);
    expect(
      screen.getByRole('link', { name: /manage events/i }),
    ).toHaveAttribute('href', '#/admin');
  });
});
