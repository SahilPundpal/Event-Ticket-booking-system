import { useState, type FormEvent } from 'react';
import {
  MapPin,
  CalendarDays,
  Armchair,
  SlidersHorizontal,
  Search,
  Plus,
  Minus,
  Ticket,
  CheckCircle2,
} from 'lucide-react';
import { api, ApiError, message } from './api';
import {
  date,
  Dialog,
  money,
  useClock,
  useResource,
  type Booking,
  type Show,
} from './ui';
import { Artwork } from './Artwork';

export function SearchForm({
  onSearch,
}: {
  onSearch: (query: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(false);
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    new FormData(e.currentTarget).forEach((v, k) => {
      if (String(v).trim()) params.set(k, String(v).trim());
    });
    const min = params.get('minPrice'),
      max = params.get('maxPrice'),
      start = params.get('startDate'),
      end = params.get('endDate');
    if (
      (min && max && Number(min) > Number(max)) ||
      (start && end && start > end)
    ) {
      setOpen(true);
      return setError(
        'Check the date and price ranges. The lower value must come first.',
      );
    }
    setActive(params.size > 0);
    setError('');
    onSearch(params.toString());
  }
  return (
    <form
      role="search"
      className="search"
      onSubmit={search}
      onReset={() => {
        setActive(false);
        setError('');
        setOpen(false);
        onSearch('');
      }}
    >
      <div className="search-row">
        <div className="field">
          <Search />
          <input
            aria-label="Search events"
            name="name"
            type="search"
            placeholder="Search by event name"
          />
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="secondary"
        >
          <SlidersHorizontal />
          Filters
        </button>
        <button className="primary">Search</button>
      </div>
      <div className="filters" hidden={!open}>
        <label>
          Venue
          <input name="venue" placeholder="Venue or city" />
        </label>
        <label>
          Category
          <input
            name="category"
            placeholder="All categories"
            list="categories"
          />
        </label>
        <datalist id="categories">
          {[
            'Music',
            'Technology',
            'Sports',
            'Comedy',
            'Workshops',
            'Theatre',
          ].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </datalist>
        <label>
          Start date (UTC)
          <input type="date" name="startDate" />
        </label>
        <label>
          End date (UTC)
          <input type="date" name="endDate" />
        </label>
        <label>
          Minimum price (₹)
          <input
            type="number"
            name="minPrice"
            min="0"
            max="9999999999.99"
            step="0.01"
            placeholder="0"
          />
        </label>
        <label>
          Maximum price (₹)
          <input
            type="number"
            name="maxPrice"
            min="0"
            max="9999999999.99"
            step="0.01"
            placeholder="No limit"
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {(open || active) && (
        <button className="link" type="reset">
          Reset filters
        </button>
      )}
    </form>
  );
}

export function useEvents() {
  const [query, setQuery] = useState('');
  const results = useResource<{ events: Show[] }>(
    query ? '/events/search?' + query : '/events',
  );
  return {
    ...results,
    onSearch: (q: string) => {
      setQuery(q);
      results.refresh();
    },
  };
}

export function Details({ event }: { event: Show }) {
  return (
    <div className="details">
      <span>
        <CalendarDays />
        <time dateTime={event.dateTime}>{date(event.dateTime)}</time>
      </span>
      <span>
        <MapPin />
        {event.venue}
      </span>
    </div>
  );
}

export function Discover() {
  const { data, state, refresh, onSearch } = useEvents();
  const [selected, select] = useState<Show | null>(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const now = useClock();
  return (
    <>
      <h1>Upcoming events</h1>
      <p>Explore what's happening and find your next live experience.</p>
      <SearchForm
        onSearch={(q) => {
          setSuccess('');
          setError('');
          onSearch(q);
        }}
      />
      {success && (
        <div className="notice between mb-6" role="status">
          <span>{success}</span>
          <a href="#/bookings">My bookings →</a>
        </div>
      )}
      {error && (
        <p className="mb-6" role="alert">
          {error}
        </p>
      )}
      {state}
      {data?.events.length === 0 && (
        <div className="empty">
          <Ticket />
          <h2>No events found</h2>
          <p>Try a different search or check back later.</p>
        </div>
      )}
      <div className="cards">
        {data?.events.map((event) => {
          const start = new Date(event.dateTime);
          const started = start.getTime() <= now;
          const seats = event.availableSeats;
          return (
            <article key={event.id} className="card">
              <div className="art">
                <Artwork category={event.category} />
                <div className="date-tile">
                  {start.toLocaleDateString('en-IN', { month: 'short' })}
                  <strong>{start.getDate()}</strong>
                </div>
              </div>
              <div className="card-content">
                <div className="between">
                  <span className="tag">{event.category}</span>
                  <span className={seats ? 'seats' : 'seats none'}>
                    <Armchair />
                    {seats.toLocaleString('en-IN')}{' '}
                    {seats === 1 ? 'seat' : 'seats'} left
                  </span>
                </div>
                <h2>{event.name}</h2>
                <Details event={event} />
                <div className="between price">
                  <div>
                    <strong>
                      {Number(event.ticketPrice) === 0
                        ? 'Free'
                        : money(event.ticketPrice)}
                    </strong>{' '}
                    <small>/ ticket</small>
                  </div>
                  <button
                    className="primary"
                    disabled={started || !seats}
                    onClick={() => {
                      select(event);
                      setError('');
                      setSuccess('');
                    }}
                  >
                    {started ? (
                      'Started'
                    ) : !seats ? (
                      'Sold out'
                    ) : (
                      <>
                        <Ticket />
                        Book
                      </>
                    )}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {selected && (
        <Purchase
          event={selected}
          started={Date.parse(selected.dateTime) <= now}
          close={() => select(null)}
          onResult={(confirmation, conflict) => {
            select(null);
            setSuccess(confirmation);
            setError(conflict);
            refresh();
            document.querySelector('main')?.scrollIntoView?.();
          }}
        />
      )}
    </>
  );
}

function Purchase({
  event,
  close,
  onResult,
  started,
}: {
  event: Show;
  close: () => void;
  onResult: (success: string, error: string) => void;
  started: boolean;
}) {
  const [quantity, setQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tickets = Number(quantity);
  const valid =
    Number.isInteger(tickets) && tickets > 0 && tickets <= event.availableSeats;
  async function book(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy || started) return;
    setBusy(true);
    setError('');
    try {
      const { booking } = await api<{ booking: Booking }>(
        '/events/' + event.id + '/book',
        { method: 'POST', body: { tickets } },
      );
      onResult(
        'Booking confirmed · ' + event.name + ' · ' + money(booking.totalPrice),
        '',
      );
    } catch (err) {
      if (err instanceof ApiError && [404, 409].includes(err.status))
        onResult('', err.message + ' Availability has been refreshed.');
      else setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Book tickets" busy={busy} close={close}>
      <form className="stack" onSubmit={book}>
        <div>
          <h3>{event.name}</h3>
          <Details event={event} />
        </div>
        <div className="between">
          <div>
            <b>Tickets</b>
            <p>{event.availableSeats} available</p>
          </div>
          <div className="counter">
            <button
              type="button"
              className="secondary"
              disabled={busy || tickets <= 1}
              aria-label="Decrease quantity"
              onClick={() => setQuantity(String(tickets - 1))}
            >
              <Minus />
            </button>
            <input
              aria-label="Tickets"
              type="number"
              min="1"
              max={event.availableSeats}
              required
              value={quantity}
              disabled={busy}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <button
              type="button"
              className="secondary"
              disabled={busy || tickets >= event.availableSeats}
              aria-label="Increase quantity"
              onClick={() => setQuantity(String(tickets + 1))}
            >
              <Plus />
            </button>
          </div>
        </div>
        <div className="summary">
          <div className="between">
            <span>Price per ticket</span>
            <span>{money(event.ticketPrice)}</span>
          </div>
          <div className="between">
            <b>Estimated total</b>
            <strong aria-live="polite">
              {valid ? money(event.ticketPrice, tickets) : '—'}
            </strong>
          </div>
        </div>
        {(!valid || started || error) && (
          <p role="alert">
            {started
              ? 'This event has started.'
              : !valid
                ? 'Choose a whole number within the available seats.'
                : error}
          </p>
        )}
        <button className="primary" disabled={busy || !valid || started}>
          <CheckCircle2 />
          {busy ? 'Booking…' : 'Confirm booking'}
        </button>
      </form>
    </Dialog>
  );
}
