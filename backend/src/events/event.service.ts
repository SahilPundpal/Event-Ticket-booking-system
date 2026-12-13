import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../prisma.js';
import type { CreateEventInput } from './schemas.js';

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

export function findUpcomingEvents() {
  const now = new Date();
  return prisma.event.findMany({
    where: { dateTime: { gt: now } },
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
