import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../prisma.js';
import type {
  CreateEventInput,
  EventSearchFilters,
  UpdateEventInput,
} from './schemas.js';

export const publicEventSelect = {
  id: true,
  eventCode: true,
  name: true,
  venue: true,
  category: true,
  dateTime: true,
  ticketPrice: true,
  availableSeats: true,
} satisfies Prisma.EventSelect;

export type PublicEvent = Prisma.EventGetPayload<{
  select: typeof publicEventSelect;
}>;

// PostgreSQL ILIKE treats backslash as the escape for wildcards.
function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function findUpcomingEvents(filters: EventSearchFilters = {}) {
  const { name, venue, category, startDate, endDate, minPrice, maxPrice } =
    filters;
  const now = new Date();
  const where: Prisma.EventWhereInput = {
    dateTime: {
      gt: now,
      gte: startDate,
      lt: endDate ? new Date(endDate.getTime() + 86_400_000) : undefined,
    },
  };

  if (name) where.name = { contains: escapeLike(name), mode: 'insensitive' };
  if (venue) where.venue = { contains: escapeLike(venue), mode: 'insensitive' };
  if (category) {
    where.category = { equals: escapeLike(category), mode: 'insensitive' };
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    where.ticketPrice = { gte: minPrice, lte: maxPrice };
  }

  return prisma.event.findMany({
    where,
    orderBy: [{ dateTime: 'asc' }, { eventCode: 'asc' }],
    select: publicEventSelect,
  });
}

// eventCode is the only client-editable unique field on Event.
function isDuplicateEventCode(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

export async function createEventRecord(input: CreateEventInput) {
  try {
    return await prisma.event.create({
      data: input,
      select: publicEventSelect,
    });
  } catch (error) {
    if (isDuplicateEventCode(error)) return null;
    throw error;
  }
}

function isEventNotFound(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
}

export async function updateEventRecord(
  id: string,
  input: UpdateEventInput,
): Promise<PublicEvent | 'duplicateCode' | 'notFound'> {
  const { eventCode, name, venue, category, dateTime, ticketPrice } = input;
  try {
    return await prisma.event.update({
      where: { id },
      data: { eventCode, name, venue, category, dateTime, ticketPrice },
      select: publicEventSelect,
    });
  } catch (error) {
    if (isDuplicateEventCode(error)) return 'duplicateCode';
    if (isEventNotFound(error)) return 'notFound';
    throw error;
  }
}

export async function incrementSeats(
  id: string,
  seats: number,
): Promise<PublicEvent | 'overflow' | 'notFound'> {
  const [event] = await prisma.event.updateManyAndReturn({
    where: { id, availableSeats: { lte: 2_147_483_647 - seats } },
    data: { availableSeats: { increment: seats } },
    select: publicEventSelect,
  });
  if (event) return event;
  const existing = await prisma.event.findUnique({
    where: { id },
    select: { id: true },
  });
  return existing ? 'overflow' : 'notFound';
}

export async function deleteEventRecord(
  id: string,
): Promise<'deleted' | 'notFound' | 'hasBookings'> {
  try {
    // The booking foreign key protects history even if a booking races this delete.
    await prisma.event.delete({ where: { id }, select: { id: true } });
    return 'deleted';
  } catch (error) {
    if (isEventNotFound(error)) return 'notFound';
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2003'
    ) {
      return 'hasBookings';
    }
    throw error;
  }
}
