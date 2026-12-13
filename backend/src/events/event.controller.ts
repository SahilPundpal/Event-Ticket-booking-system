import type { Request, Response } from 'express';
import {
  createEventRecord,
  findUpcomingEvents,
  type PublicEvent,
} from './event.service.js';
import {
  createEventSchema,
  eventSearchSchema,
  type EventSearchFilters,
} from './schemas.js';

function serializeEvent(event: PublicEvent) {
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

export async function createEvent(req: Request, res: Response) {
  const input = createEventSchema.safeParse(req.body);
  if (!input.success) {
    const issue = input.error.issues[0];
    const error = issue.path.length
      ? `${String(issue.path[0])}: ${issue.message}`
      : 'Expected an event object with only the supported fields.';
    res.status(400).json({ error });
    return;
  }

  const event = await createEventRecord(input.data);
  if (!event) {
    res.status(409).json({ error: 'Event code already exists.' });
    return;
  }

  res.status(201).json({ event: serializeEvent(event) });
}
