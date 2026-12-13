import { useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, Armchair } from 'lucide-react';
import { api, message } from './api';
import { date, Dialog, money, type Show } from './ui';
import { Artwork } from './Artwork';
import { useEvents, SearchForm } from './Discover';

type Action =
  | { kind: 'Create event'; event?: undefined }
  | { kind: 'Edit event' | 'Delete event' | 'Add seats'; event: Show };

export function Admin() {
  const { data, state, refresh, onSearch } = useEvents();
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState('');
  function open(next: Action) {
    setNotice('');
    setAction(next);
  }
  return (
    <>
      <div className="between">
        <div>
          <h1>Manage events</h1>
          <p>Update upcoming events and ticket availability.</p>
        </div>
        <button
          className="primary"
          onClick={() => open({ kind: 'Create event' })}
        >
          <Plus />
          Create event
        </button>
      </div>
      <SearchForm onSearch={onSearch} />
      {notice && (
        <p role="status" className="notice mb-6">
          {notice}
        </p>
      )}
      {state}
      {data?.events.length === 0 && (
        <div className="empty">
          <h2>No events found</h2>
        </div>
      )}
      <div className="management">
        {data?.events.map((event) => (
          <article key={event.id}>
            <div>
              <div className="art">
                <Artwork category={event.category} />
              </div>
              <div>
                <small>
                  {event.eventCode} · {event.category}
                </small>
                <h2>{event.name}</h2>
                <p>{event.venue}</p>
                <p>{date(event.dateTime)}</p>
              </div>
            </div>
            <div>
              <b>{money(event.ticketPrice)}</b>
              <p>{event.availableSeats} seats left</p>
            </div>
            <div className="actions">
              <button
                className="secondary"
                onClick={() => open({ kind: 'Edit event', event })}
              >
                <Pencil />
                Edit
              </button>
              <button
                className="secondary"
                onClick={() => open({ kind: 'Add seats', event })}
              >
                <Armchair />
                Add seats
              </button>
              <button
                className="plain remove"
                aria-label={'Delete ' + event.name}
                onClick={() => open({ kind: 'Delete event', event })}
              >
                <Trash2 />
              </button>
            </div>
          </article>
        ))}
      </div>
      {action && (
        <Editor
          action={action}
          close={() => setAction(null)}
          saved={(label) => {
            setNotice(label);
            setAction(null);
            refresh();
          }}
        />
      )}
    </>
  );
}

function localTime(value: string) {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, -1);
}

function Editor({
  action,
  close,
  saved,
}: {
  action: Action;
  close: () => void;
  saved: (notice: string) => void;
}) {
  const { kind, event } = action;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const deleting = kind === 'Delete event';
  const creating = kind === 'Create event';
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = new FormData(e.currentTarget);
    const text = (key: string) => String(values.get(key) ?? '').trim();
    const path = event ? '/events/' + event.id : '/events';
    setBusy(true);
    setError('');
    try {
      if (kind === 'Delete event') {
        await api(path, { method: 'DELETE' });
        saved('Event deleted.');
      } else if (kind === 'Add seats') {
        await api(path + '/add-seats', {
          method: 'POST',
          body: { seats: Number(text('seats')) },
        });
        saved('Available seats updated.');
      } else {
        const body = {
          eventCode: text('eventCode'),
          name: text('name'),
          category: text('category'),
          venue: text('venue'),
          ticketPrice: Number(text('ticketPrice')),
          dateTime: new Date(text('dateTime')).toISOString(),
          ...(creating
            ? { availableSeats: Number(text('availableSeats')) }
            : {}),
        };
        if (!body.eventCode || !body.name || !body.venue || !body.category)
          return setError('Complete all event fields.');
        if (Date.parse(body.dateTime) <= Date.now())
          return setError('Choose a future event time.');
        await api(path, { method: creating ? 'POST' : 'PUT', body });
        saved(creating ? 'Event created.' : 'Changes saved.');
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={kind} busy={busy} close={close}>
      <form className="editor" onSubmit={submit}>
        {deleting ? (
          <div className="wide">
            <h3>{event.name}</h3>
            <p>
              Delete this event permanently? Events with booking history cannot
              be deleted.
            </p>
          </div>
        ) : kind === 'Add seats' ? (
          <>
            <div className="wide">
              <h3>{event.name}</h3>
              <p>{event.availableSeats} seats currently available</p>
            </div>
            <label className="wide">
              Additional seats
              <input
                name="seats"
                required
                type="number"
                min="1"
                max="2147483647"
              />
            </label>
          </>
        ) : (
          <>
            <label className="wide">
              Event name
              <input required name="name" defaultValue={event?.name} />
            </label>
            <label>
              Event code
              <input
                required
                name="eventCode"
                defaultValue={event?.eventCode}
              />
            </label>
            <label>
              Category
              <input required name="category" defaultValue={event?.category} />
            </label>
            <label className="wide">
              Venue
              <input required name="venue" defaultValue={event?.venue} />
            </label>
            <label className="wide">
              Date and time (local)
              <input
                required
                name="dateTime"
                type="datetime-local"
                step="0.001"
                defaultValue={event ? localTime(event.dateTime) : undefined}
              />
            </label>
            <label>
              Ticket price (₹)
              <input
                required
                name="ticketPrice"
                type="number"
                step="0.01"
                min="0"
                max="9999999999.99"
                defaultValue={event?.ticketPrice}
              />
            </label>
            {creating && (
              <label>
                Available seats
                <input
                  required
                  name="availableSeats"
                  type="number"
                  min="0"
                  max="2147483647"
                />
              </label>
            )}
          </>
        )}
        {error && (
          <p className="wide" role="alert">
            {error}
          </p>
        )}
        <div className="actions wide">
          <button
            type="button"
            disabled={busy}
            className="secondary"
            onClick={close}
          >
            Cancel
          </button>
          <button className={deleting ? 'danger' : 'primary'} disabled={busy}>
            {busy
              ? 'Please wait…'
              : kind === 'Edit event'
                ? 'Save changes'
                : kind}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
