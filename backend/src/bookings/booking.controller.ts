import type { Request, Response } from 'express';
import { z } from 'zod';
import { eventIdSchema, positiveQuantity } from '../events/schemas.js';
import { serializeEvent } from '../events/event.controller.js';
import type { Booking } from '../generated/prisma/client.js';
import { findBookings, reserveTickets } from './booking.service.js';

function serializeBooking(booking: Booking) {
  const {
    id,
    userId,
    eventId,
    tickets,
    totalPrice,
    status,
    bookedAt,
    cancelledAt,
  } = booking;
  return {
    id,
    userId,
    eventId,
    tickets,
    totalPrice: totalPrice.toFixed(2),
    status,
    bookedAt: bookedAt.toISOString(),
    cancelledAt: cancelledAt?.toISOString() ?? null,
  };
}

export async function myBookings(req: Request, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const rows = await findBookings(req.user.id);
  res.json({
    bookings: rows.map((row) => ({
      ...serializeBooking(row),
      event: serializeEvent(row.event),
    })),
  });
}

const bookingSchema = z.strictObject({ tickets: positiveQuantity });

export async function bookTickets(req: Request, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const id = eventIdSchema.safeParse(req.params.id);
  const input = bookingSchema.safeParse(req.body);
  if (!id.success || !input.success)
    return res.status(400).json({
      error: 'Provide a valid event ID and a positive whole number of tickets.',
    });

  const result = await reserveTickets(req.user.id, id.data, input.data.tickets);
  if (result === 'unauthorized')
    return res.status(401).json({ error: 'Unauthorized' });
  if (result === 'notFound')
    return res.status(404).json({ error: 'Event not found.' });
  if (result === 'started')
    return res.status(409).json({ error: 'This event has already started.' });
  if (result === 'unavailable')
    return res.status(409).json({ error: 'Not enough seats available.' });

  const {
    id: bookingId,
    userId,
    eventId,
    tickets,
    totalPrice,
    status,
    bookedAt,
  } = result;
  res.status(201).json({
    booking: {
      id: bookingId,
      userId,
      eventId,
      tickets,
      totalPrice: totalPrice.toFixed(2),
      status,
      bookedAt: bookedAt.toISOString(),
    },
  });
}
