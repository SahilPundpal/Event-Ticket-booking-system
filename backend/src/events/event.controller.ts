import type { Request, Response } from 'express';
import type { ZodError } from 'zod';
import {
  incrementSeats,
  createEventRecord,
  deleteEventRecord,
  findUpcomingEvents,
  type PublicEvent,
  updateEventRecord,
} from './event.service.js';
import {
  addSeatsSchema,
  createEventSchema,
  eventIdSchema,
  eventSearchSchema,
  type EventSearchFilters,
  updateEventSchema,
} from './schemas.js';

export function serializeEvent(event: PublicEvent) {
  return {
    ...event,
    dateTime: event.dateTime.toISOString(),
    ticketPrice: event.ticketPrice.toString(),
  };
}

async function sendUpcomingEvents(res: Response, filters?: EventSearchFilters) {
  const events = await findUpcomingEvents(filters);
  res.status(200).json({ events: events.map(serializeEvent) });
}

export function listEvents(_req: Request, res: Response) {
  return sendUpcomingEvents(res);
}

export function searchEvents(req: Request, res: Response) {
  const input = eventSearchSchema.safeParse(req.query);
  if (!input.success) {
    res.status(400).json({ error: 'Invalid event search parameters.' });
    return;
  }
  return sendUpcomingEvents(res, input.data);
}

function sendInvalidEvent(res: Response, validation: ZodError) {
  const issue = validation.issues[0];
  const error = issue.path.length
    ? `${String(issue.path[0])}: ${issue.message}`
    : 'Expected an event object with only the supported fields.';
  res.status(400).json({ error });
}

const eventCodeConflict = { error: 'Event code already exists.' };
const eventNotFound = { error: 'Event not found.' };

export async function createEvent(req: Request, res: Response) {
  const input = createEventSchema.safeParse(req.body);
  if (!input.success) return sendInvalidEvent(res, input.error);

  const event = await createEventRecord(input.data);
  if (!event) {
    res.status(409).json(eventCodeConflict);
    return;
  }

  res.status(201).json({ event: serializeEvent(event) });
}

function requireEventId(req: Request, res: Response) {
  const id = eventIdSchema.safeParse(req.params.id);
  if (id.success) return id.data;
  res.status(400).json({ error: 'Invalid event ID.' });
}

export async function addSeats(req: Request, res: Response) {
  const id = requireEventId(req, res);
  if (!id) return;
  const input = addSeatsSchema.safeParse(req.body);
  if (!input.success) {
    res
      .status(400)
      .json({ error: 'Provide a positive whole number of seats.' });
    return;
  }
  const event = await incrementSeats(id, input.data.seats);
  if (event === 'notFound') {
    res.status(404).json(eventNotFound);
    return;
  }
  if (event === 'overflow') {
    res
      .status(409)
      .json({ error: 'This addition would exceed the seat limit.' });
    return;
  }
  res.status(200).json({ event: serializeEvent(event) });
}

export async function updateEvent(req: Request, res: Response) {
  const id = requireEventId(req, res);
  if (!id) return;

  const input = updateEventSchema.safeParse(req.body);
  if (!input.success) return sendInvalidEvent(res, input.error);

  const event = await updateEventRecord(id, input.data);
  if (event === 'notFound') {
    res.status(404).json(eventNotFound);
    return;
  }
  if (event === 'duplicateCode') {
    res.status(409).json(eventCodeConflict);
    return;
  }

  res.status(200).json({ event: serializeEvent(event) });
}

export async function deleteEvent(req: Request, res: Response) {
  const id = requireEventId(req, res);
  if (!id) return;

  const result = await deleteEventRecord(id);
  if (result === 'notFound') {
    res.status(404).json(eventNotFound);
    return;
  }
  if (result === 'hasBookings') {
    res
      .status(409)
      .json({ error: 'Cannot delete an event with existing bookings.' });
    return;
  }

  res.status(204).end();
}
