import { Prisma, type Booking } from '../generated/prisma/client.js';
import { prisma } from '../prisma.js';
import { publicEventSelect } from '../events/event.service.js';

export function findBookings(userId: string) {
  return prisma.booking.findMany({
    where: { userId },
    orderBy: [{ bookedAt: 'desc' }, { id: 'asc' }],
    include: { event: { select: publicEventSelect } },
  });
}

async function inventoryTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(work, {
        maxWait: 10000,
        timeout: 15000,
      });
    } catch (error) {
      // Only retry transactions PostgreSQL has definitively aborted.
      if (
        attempt >= 2 ||
        !(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034'
        )
      )
        throw error;
    }
  }
}

class RestorationConflict extends Error {}
type Cancellation =
  Booking | 'notFound' | 'forbidden' | 'cancelled' | 'blocked';

export async function cancelReservation(
  userId: string,
  id: string,
): Promise<Cancellation> {
  try {
    return await inventoryTransaction<Cancellation>(async (tx) => {
      // Only the winner of the conditional status change may restore inventory.
      const [booking] = await tx.booking.updateManyAndReturn({
        where: { id, userId, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (!booking) {
        const existing = await tx.booking.findUnique({
          where: { id },
          select: { userId: true },
        });
        if (!existing) return 'notFound';
        return existing.userId === userId ? 'cancelled' : 'forbidden';
      }
      const count = await tx.$executeRaw`
        WITH locked AS (
          SELECT id FROM "Event" WHERE id = ${booking.eventId}::uuid FOR UPDATE
        )
        UPDATE "Event" e
        SET "availableSeats" = e."availableSeats" + ${booking.tickets}::int,
            "updatedAt" = clock_timestamp()
        FROM locked
        WHERE e.id = locked.id AND e."dateTime" > clock_timestamp()
          AND e."availableSeats" <= 2147483647 - ${booking.tickets}::int
      `;
      // Throw inside the transaction to undo the tentative status change.
      if (count !== 1) throw new RestorationConflict();
      return booking;
    });
  } catch (error) {
    if (error instanceof RestorationConflict) return 'blocked';
    throw error;
  }
}

type Reservation =
  Booking | 'notFound' | 'started' | 'unavailable' | 'unauthorized';

export async function reserveTickets(
  userId: string,
  eventId: string,
  tickets: number,
): Promise<Reservation> {
  try {
    return await inventoryTransaction<Reservation>(async (tx) => {
      // Lock before checking the wall clock, including after waiting for a writer.
      // PostgreSQL NUMERIC computes the total from the very row we reserved.
      const [reservation] = await tx.$queryRaw<{ total: string }[]>`
        WITH locked AS (
          SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE
        )
        UPDATE "Event" e
        SET "availableSeats" = e."availableSeats" - ${tickets}::int,
            "updatedAt" = clock_timestamp()
        FROM locked
        WHERE e.id = locked.id AND e."availableSeats" >= ${tickets}::int
          AND e."dateTime" > clock_timestamp()
        RETURNING (e."ticketPrice" * ${tickets}::int)::text AS total
      `;

      if (!reservation) {
        // No insert will run to enforce the user FK on this path.
        const [reason] = await tx.$queryRaw<
          { active: boolean; started: boolean | null }[]
        >`
          SELECT EXISTS(SELECT 1 FROM "User" WHERE id = ${userId}::uuid) AS active,
            (SELECT "dateTime" <= clock_timestamp() FROM "Event" WHERE id = ${eventId}::uuid) AS started
        `;
        if (!reason.active) return 'unauthorized';
        if (reason.started === null) return 'notFound';
        return reason.started ? 'started' : 'unavailable';
      }
      return tx.booking.create({
        data: { userId, eventId, tickets, totalPrice: reservation.total },
      });
    });
  } catch (error) {
    // The event remains locked through insert. A missing user FK aborts both writes.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2003'
    )
      return 'unauthorized';
    throw error;
  }
}
