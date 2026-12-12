import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../prisma.js';
import type { CreateEventInput } from './schemas.js';

export async function createEventRecord(input: CreateEventInput) {
  try {
    return await prisma.event.create({
      data: input,
      select: {
        id: true,
        eventCode: true,
        name: true,
        venue: true,
        category: true,
        dateTime: true,
        ticketPrice: true,
        availableSeats: true,
      },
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
