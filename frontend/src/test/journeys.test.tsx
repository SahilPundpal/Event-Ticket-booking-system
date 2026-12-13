import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { it, expect } from 'vitest';
import { App } from '../App';
import { api, reply, session, visit } from './browser';

const event = {
  id: crypto.randomUUID(),
  eventCode: 'JAZZ',
  name: 'Rooftop Jazz',
  category: 'Music',
  venue: 'Pune',
  dateTime: new Date(Date.now() + 86400000).toISOString(),
  ticketPrice: '1499.95',
  availableSeats: 2,
};
const booking = {
  id: crypto.randomUUID(),
  eventId: event.id,
  userId: crypto.randomUUID(),
  status: 'CONFIRMED',
  tickets: 2,
  totalPrice: '2999.90',
  bookedAt: new Date().toISOString(),
};
function start() {
  visit('events', session());
  api.mockResolvedValueOnce(reply({ events: [event] }));
  render(<App />);
  return userEvent.setup();
}

it('loads real event fields with bearer authentication and disables sold-out events', async () => {
  const token = session();
  visit('events', token);
  api.mockResolvedValueOnce(
    reply({ events: [{ ...event, availableSeats: 0 }] }),
  );
  render(<App />);
  expect(await screen.findByText(event.name)).toBeVisible();
  expect(screen.getByText(event.venue)).toBeVisible();
  expect(screen.getByRole('button', { name: /sold out/i })).toBeDisabled();
  expect(api.mock.calls[0][0]).toBe('/api/events');
  expect(
    new Headers(api.mock.calls[0][1]?.headers).get('Authorization') ===
      'Bearer ' + token,
  ).toBe(true);
});

it('combines search fields, shows empty results and resets to the full list', async () => {
  const user = start();
  await screen.findByText(event.name);
  await user.type(screen.getByRole('searchbox'), 'Jazz');
  await user.click(screen.getByRole('button', { name: /filters/i }));
  await user.type(screen.getByLabelText(/^venue$/i), 'Pune');
  await user.type(screen.getByLabelText(/minimum price/i), '10');
  api.mockResolvedValueOnce(reply({ events: [] }));
  await user.click(screen.getByRole('button', { name: /^search$/i }));
  expect(await screen.findByText(/no events found/i)).toBeVisible();
  const url = new URL(String(api.mock.calls[1][0]), location.href);
  expect(url.pathname).toBe('/api/events/search');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    name: 'Jazz',
    venue: 'Pune',
    minPrice: '10',
  });
  api.mockResolvedValueOnce(reply({ events: [event] }));
  await user.click(screen.getByRole('button', { name: /reset filters/i }));
  expect(await screen.findByText(event.name)).toBeVisible();
  expect(api.mock.calls[2][0]).toBe('/api/events');
});

it('limits quantity, previews the exact total, submits only tickets and reloads inventory', async () => {
  const user = start();
  await user.click(await screen.findByRole('button', { name: /^book$/i }));
  const modal = within(screen.getByRole('dialog'));
  expect(modal.getByRole('button', { name: /decrease/i })).toBeDisabled();
  const plus = modal.getByRole('button', { name: /increase/i });
  await user.click(plus);
  expect(plus).toBeDisabled();
  expect(modal.getByText('₹2,999.90')).toBeVisible();
  api
    .mockResolvedValueOnce(reply({ booking }, 201))
    .mockResolvedValueOnce(
      reply({ events: [{ ...event, availableSeats: 0 }] }),
    );
  await user.click(modal.getByRole('button', { name: /confirm booking/i }));
  expect(await screen.findByText(/booking confirmed/i)).toBeVisible();
  expect(api.mock.calls[1][0]).toBe('/api/events/' + event.id + '/book');
  expect(api.mock.calls[1][1]).toMatchObject({
    method: 'POST',
    body: JSON.stringify({ tickets: 2 }),
  });
  expect(
    await screen.findByRole('button', { name: /sold out/i }),
  ).toBeDisabled();
});

it('refreshes stale availability after a booking conflict', async () => {
  const user = start();
  await user.click(await screen.findByRole('button', { name: /^book$/i }));
  api
    .mockResolvedValueOnce(reply({ error: 'Not enough seats available.' }, 409))
    .mockResolvedValueOnce(
      reply({ events: [{ ...event, availableSeats: 0 }] }),
    );
  await user.click(screen.getByRole('button', { name: /confirm booking/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /not enough seats/i,
  );
  expect(
    await screen.findByRole('button', { name: /sold out/i }),
  ).toBeDisabled();
});

it('uses the historical total, requires confirmation and refreshes cancelled history', async () => {
  const user = userEvent.setup();
  visit('bookings', session());
  const row = { ...booking, event: { ...event, ticketPrice: '1' } };
  api
    .mockResolvedValueOnce(reply({ bookings: [row] }))
    .mockResolvedValueOnce(
      reply({ booking: { ...booking, status: 'CANCELLED' } }),
    )
    .mockResolvedValueOnce(
      reply({ bookings: [{ ...row, status: 'CANCELLED' }] }),
    );
  render(<App />);
  expect(await screen.findByText(event.name)).toBeVisible();
  expect(screen.getByText('₹2,999.90')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /cancel booking/i }));
  expect(api).toHaveBeenCalledTimes(1);
  await user.click(
    screen.getByRole('button', { name: /confirm cancellation/i }),
  );
  expect(await screen.findByText(/^cancelled$/i)).toBeVisible();
  expect(api.mock.calls.map((c) => c[0])).toEqual([
    '/api/bookings/me',
    '/api/bookings/' + booking.id + '/cancel',
    '/api/bookings/me',
  ]);
  expect(api.mock.calls[1][1]?.method).toBe('POST');
  expect(screen.queryByRole('button', { name: /cancel booking/i })).toBeNull();
});

it('expires an active session when the server rejects the token', async () => {
  visit('events', session());
  api.mockResolvedValueOnce(reply({ error: 'Unauthorized' }, 401));
  render(<App />);
  await waitFor(() =>
    expect(sessionStorage.getItem('eventora.token')).toBeNull(),
  );
  expect(screen.getByRole('button', { name: /sign in/i })).toBeVisible();
});
