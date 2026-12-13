import type { Request, Response } from 'express';
import {
  createEventRecord,
  findUpcomingEvents,
  type PublicEvent,
} from './event.service.js';
import { createEventSchema } from './schemas.js';

function serializeEvent(event: PublicEvent) {
  return {
    ...event,
    dateTime: event.dateTime.toISOString(),
    ticketPrice: event.ticketPrice.toString(),
  };
}

export async function listEvents(_req: Request, res: Response) {
  const events = await findUpcomingEvents();
  res.status(200).json({ events: events.map(serializeEvent) });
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
