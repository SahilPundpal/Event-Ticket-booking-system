import express, { type ErrorRequestHandler } from 'express';
import { authenticate, requireRole } from './auth/auth.middleware.js';
import { login } from './auth/login.controller.js';
import { register } from './auth/registration.controller.js';
import {
  bookTickets,
  myBookings,
  cancelBooking,
} from './bookings/booking.controller.js';
import {
  addSeats,
  createEvent,
  deleteEvent,
  listEvents,
  searchEvents,
  updateEvent,
} from './events/event.controller.js';
import { parseEventNumber } from './events/schemas.js';

export const app = express();
const parseEventBody = express.json({ reviver: parseEventNumber });

app.post('/api/auth/register', express.json(), register);
app.post('/api/auth/login', express.json(), login);
app.get('/api/events', authenticate, listEvents);
app.get('/api/bookings/me', authenticate, myBookings);
app.post('/api/bookings/:id/cancel', authenticate, cancelBooking);
app.get('/api/events/search', authenticate, searchEvents);
app.post('/api/events/:id/book', authenticate, parseEventBody, bookTickets);
app.post(
  '/api/events/:id/add-seats',
  authenticate,
  requireRole('ADMIN'),
  parseEventBody,
  addSeats,
);
app.post(
  '/api/events',
  authenticate,
  requireRole('ADMIN'),
  parseEventBody,
  createEvent,
);
app.put(
  '/api/events/:id',
  authenticate,
  requireRole('ADMIN'),
  parseEventBody,
  updateEvent,
);
app.delete('/api/events/:id', authenticate, requireRole('ADMIN'), deleteEvent);

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  // JSON parser errors can contain the original request body.
  const status = error?.status;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    res.status(status).json({ error: 'Invalid request body.' });
    return;
  }

  res.status(500).json({ error: 'Internal server error.' });
};

app.use(handleError);
