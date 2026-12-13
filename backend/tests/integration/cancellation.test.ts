import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, it, expect } from 'vitest';
import { prisma } from '../../src/prisma.js';
import {
  account,
  app,
  createEvent,
  readEvent,
  race,
  type Account,
} from './fixtures.js';

describe('POST /api/bookings/:id/cancel', () => {
  let owner: Account, other: Account, admin: Account;
  beforeAll(async () => {
    owner = await account();
    other = await account();
    admin = await account('ADMIN');
  }, 60000);

  async function fixture(buyer = owner, seats = 5, date?: Date) {
    const event = await createEvent(seats, date);
    const booking = await prisma.booking.create({
      data: {
        userId: buyer.id,
        eventId: event.id,
        tickets: 3,
        totalPrice: '149.70',
      },
    });
    return { event, booking };
  }
  function cancel(id: string, buyer?: Account) {
    const call = request(app).post(`/api/bookings/${id}/cancel`);
    return buyer ? call.set('Authorization', buyer.auth) : call;
  }
  it('requires authentication', async () => {
    const { booking, event } = await fixture();
    const response = await cancel(booking.id);
    expect(response.status).toBe(401);
    expect(await readEvent(event.id)).toEqual({
      ...event,
      bookings: [booking],
    });
  });
  it.each(['USER', 'ADMIN'])(
    'rejects a different %s even with a forged owner field',
    async (role) => {
      const { event, booking } = await fixture();
      const response = await cancel(
        booking.id,
        role === 'ADMIN' ? admin : other,
      ).send({ userId: owner.id });
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Forbidden' });
      expect(await readEvent(event.id)).toEqual({
        ...event,
        bookings: [booking],
      });
    },
  );
  it('rejects malformed IDs', async () => {
    expect((await cancel('broken', owner)).status).toBe(400);
  });
  it('returns a JSON error for missing bookings', async () => {
    const res = await cancel(randomUUID(), owner);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Booking not found.' });
  });
  it.each(['USER', 'ADMIN'])(
    'lets a %s cancel their own tickets once and preserves the original charge',
    async (role) => {
      const buyer = role === 'ADMIN' ? admin : owner;
      const { event, booking } = await fixture(buyer, 0);
      const response = await cancel(booking.id, buyer);
      expect(response.status).toBe(200);
      const saved = await readEvent(event.id);
      expect(saved.availableSeats).toBe(3);
      expect(saved.bookings).toEqual([
        { ...booking, status: 'CANCELLED', cancelledAt: expect.any(Date) },
      ]);
      expect(response.body).toEqual({
        booking: {
          ...booking,
          status: 'CANCELLED',
          cancelledAt: saved.bookings[0].cancelledAt?.toISOString(),
          totalPrice: '149.70',
          bookedAt: booking.bookedAt.toISOString(),
        },
      });
      expect((await cancel(booking.id, buyer)).status).toBe(409);
      expect(await readEvent(event.id)).toEqual(saved);
    },
  );
  it.each([0, -86400000])(
    'rejects an event that has started (offset %i ms)',
    async (offset) => {
      const { event, booking } = await fixture(
        owner,
        2,
        new Date(Date.now() + offset),
      );
      expect((await cancel(booking.id, owner)).status).toBe(409);
      expect(await readEvent(event.id)).toEqual({
        ...event,
        bookings: [booking],
      });
    },
  );
  it('rolls back the status and cancellation timestamp if restoration would overflow', async () => {
    const { event, booking } = await fixture(owner, 2147483646);
    const response = await cancel(booking.id, owner);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: expect.stringMatching(/seats|inventory/i),
    });
    expect(await readEvent(event.id)).toEqual({
      ...event,
      bookings: [booking],
    });
  });
  it('allows exactly one of five simultaneous cancellations to restore seats', async () => {
    const { event, booking } = await fixture();
    const statuses = await race(
      Array.from({ length: 5 }, () => cancel(booking.id, owner)),
    );
    expect(statuses.sort()).toEqual([200, 409, 409, 409, 409]);
    const saved = await readEvent(event.id);
    expect(saved.availableSeats).toBe(8);
    expect(saved.bookings).toEqual([
      { ...booking, status: 'CANCELLED', cancelledAt: expect.any(Date) },
    ]);
  });
});
