import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { it, expect } from 'vitest';
import { App } from '../App';
import { api, reply, session, visit } from './browser';

const event = {
  id: crypto.randomUUID(),
  eventCode: 'QA',
  name: 'Indie Evening',
  category: 'Music',
  venue: 'Pune',
  dateTime: new Date(Date.now() + 86400000).toISOString(),
  ticketPrice: '499.95',
  availableSeats: 24,
};
async function manage() {
  visit('admin', session('ADMIN'));
  api.mockResolvedValueOnce(reply({ events: [event] }));
  render(<App />);
  await screen.findByText(event.name);
  return userEvent.setup();
}

it('lets an admin set starting inventory only at creation and sends six fields on edit', async () => {
  const user = await manage();
  await user.click(screen.getByRole('button', { name: /create event/i }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByLabelText(/available seats/i)).toBeEnabled();
  await user.click(dialog.getByRole('button', { name: /^cancel$/i }));
  await user.click(screen.getByRole('button', { name: /edit/i }));
  expect(screen.queryByLabelText(/available seats/i)).toBeNull();
  const name = screen.getByLabelText(/event name/i);
  await user.clear(name);
  await user.type(name, 'Indie Night');
  api
    .mockResolvedValueOnce(reply({ event: { ...event, name: 'Indie Night' } }))
    .mockResolvedValueOnce(
      reply({ events: [{ ...event, name: 'Indie Night' }] }),
    );
  await user.click(screen.getByRole('button', { name: /save changes/i }));
  expect(await screen.findByText('Indie Night')).toBeVisible();
  const [url, options] = api.mock.calls[1];
  expect(url).toBe('/api/events/' + event.id);
  expect(options?.method).toBe('PUT');
  expect(JSON.parse(String(options?.body))).toEqual({
    name: 'Indie Night',
    eventCode: 'QA',
    venue: 'Pune',
    category: 'Music',
    dateTime: expect.any(String),
    ticketPrice: 499.95,
  });
});

it('adds seats through the dedicated endpoint', async () => {
  const user = await manage();
  await user.click(screen.getByRole('button', { name: /add seats/i }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByRole('spinbutton'), '8');
  api.mockResolvedValueOnce(reply({ event: { ...event, availableSeats: 32 } }));
  await user.click(dialog.getByRole('button', { name: /add seats/i }));
  expect(api.mock.calls[1][0]).toBe('/api/events/' + event.id + '/add-seats');
  expect(api.mock.calls[1][1]).toMatchObject({
    method: 'POST',
    body: JSON.stringify({ seats: 8 }),
  });
});

it('confirms deletion and keeps the event visible on a booking conflict', async () => {
  const user = await manage();
  await user.click(screen.getByRole('button', { name: /delete/i }));
  expect(api).toHaveBeenCalledTimes(1);
  api.mockResolvedValueOnce(
    reply({ error: 'Cannot delete an event with existing bookings.' }, 409),
  );
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: /delete event/i,
    }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(/bookings/i);
  expect(api.mock.calls[1][1]?.method).toBe('DELETE');
  expect(screen.getAllByText(event.name).length).toBeGreaterThan(0);
});
