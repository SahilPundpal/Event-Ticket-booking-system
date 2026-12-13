import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../prisma.js';
import type { CreateEventInput, EventSearchFilters } from './schemas.js';

const publicEventSelect = {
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

export async function createEventRecord(input: CreateEventInput) {
  try {
    return await prisma.event.create({
      data: input,
      select: publicEventSelect,
    });
  } catch (error) {
    // eventCode is the only client-supplied unique field. Let the index
    // decide which concurrent insert succeeds.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return null;
    }
    throw error;
  }
}
