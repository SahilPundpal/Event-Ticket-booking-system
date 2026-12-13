import { useRef, useEffect, useState, type ReactNode } from 'react';
import { X, LoaderCircle } from 'lucide-react';
import { api, message } from './api';

export type Show = {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: string;
  availableSeats: number;
};
export type Booking = {
  id: string;
  eventId: string;
  userId: string;
  tickets: number;
  totalPrice: string;
  bookedAt: string;
  status: 'CONFIRMED' | 'CANCELLED';
  cancelledAt?: string | null;
};
export type Entry = Booking & { event: Show };
export function money(value: string, count = 1) {
  const [whole, fraction = ''] = value.split('.');
  const amount =
    (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) * BigInt(count);
  return (
    '₹' +
    (amount / 100n).toLocaleString('en-IN') +
    '.' +
    String(amount % 100n).padStart(2, '0')
  );
}
export function date(value: string) {
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Load<T> = { url: string; revision: number; data?: T; error?: string };
export function useResource<T>(url: string) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Load<T>>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api<T>(url, { signal })
      .then((data) => {
        if (!signal.aborted) setResult({ url, revision, data });
      })
      .catch((err) => {
        if (!signal.aborted) setResult({ url, revision, error: message(err) });
      });
    return () => controller.abort();
  }, [url, revision]);
  const current =
    result?.url === url && result.revision === revision ? result : null;
  const refresh = () => setRevision((r) => r + 1);
  const state = !current ? (
    <div className="empty" role="status">
      <LoaderCircle className="animate-spin" />
      Loading…
    </div>
  ) : current.error ? (
    <div className="empty">
      <p role="alert">{current.error}</p>
      <button className="secondary" onClick={refresh}>
        Try again
      </button>
    </div>
  ) : null;
  return { data: current?.data, state, refresh };
}

export function Dialog({
  title,
  busy,
  close,
  children,
}: {
  title: string;
  busy: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => dialog.close?.();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="between">
        <h2 id="dialog-title">{title}</h2>
        <button
          className="plain"
          aria-label="Close"
          onClick={close}
          disabled={busy}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
