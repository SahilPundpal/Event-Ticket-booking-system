import { useState } from 'react';
import { Ticket } from 'lucide-react';
import { api, message } from './api';
import { date, Dialog, money, useClock, useResource, type Entry } from './ui';
import { Artwork } from './Artwork';
import { Details } from './Discover';

export function Bookings() {
  const { data, state, refresh } = useResource<{ bookings: Entry[] }>(
    '/bookings/me',
  );
  const [selected, select] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const now = useClock();
  async function cancel() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await api('/bookings/' + selected.id + '/cancel', { method: 'POST' });
      setNotice('Booking cancelled. Your tickets have been released.');
    } catch (err) {
      setError(message(err));
    } finally {
      select(null);
      setBusy(false);
      refresh();
    }
  }
  return (
    <>
      <h1>My bookings</h1>
      <p>Your tickets and booking history, newest first.</p>
      <div className="stack mt-8">
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {state}
        {data?.bookings.length === 0 && (
          <div className="empty">
            <Ticket />
            <h2>No bookings yet</h2>
            <a href="#/events">Find an event →</a>
          </div>
        )}
        {data?.bookings.map((row) => {
          const confirmed = row.status === 'CONFIRMED';
          return (
            <article key={row.id} className="entry">
              <div className="art">
                <Artwork category={row.event.category} />
              </div>
              <div className="grow">
                <span className={confirmed ? 'tag ok' : 'tag off'}>
                  {confirmed ? 'Confirmed' : 'Cancelled'}
                </span>
                <h2>{row.event.name}</h2>
                <Details event={row.event} />
                <p className="text-sm mt-3">Booked {date(row.bookedAt)}</p>
              </div>
              <div className="entry-actions">
                <p>
                  {row.tickets} {row.tickets === 1 ? 'ticket' : 'tickets'}
                </p>
                <strong>{money(row.totalPrice)}</strong>
                {confirmed && Date.parse(row.event.dateTime) > now && (
                  <button
                    className="secondary"
                    onClick={() => {
                      select(row);
                      setNotice('');
                      setError('');
                    }}
                  >
                    Cancel booking
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {selected && (
        <Dialog title="Cancel booking?" busy={busy} close={() => select(null)}>
          <p>
            Release {selected.tickets}{' '}
            {selected.tickets === 1 ? 'ticket' : 'tickets'} for{' '}
            <b>{selected.event.name}</b>? This cannot be undone.
          </p>
          <div className="actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => select(null)}
            >
              Keep tickets
            </button>
            <button
              className="danger"
              disabled={busy || Date.parse(selected.event.dateTime) <= now}
              onClick={cancel}
            >
              {busy ? 'Cancelling…' : 'Confirm cancellation'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
