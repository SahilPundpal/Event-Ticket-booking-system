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

describe('POST /api/events/:id/add-seats', () => {
  let user: Account, admin: Account;
  beforeAll(async () => {
    user = await account();
    admin = await account('ADMIN');
  }, 60000);

  function add(id: string, body: object, auth = admin.auth) {
    const call = request(app).post(`/api/events/${id}/add-seats`);
    if (auth) call.set('Authorization', auth);
    return call.send(body);
  }

  it.each(['missing', 'invalid', 'user'])(
    'rejects %s authorization without changing inventory',
    async (kind) => {
      const event = await createEvent();
      const auth =
        kind === 'missing'
          ? ''
          : kind === 'invalid'
            ? 'Bearer invalid'
            : user.auth;
      const response = await add(event.id, { seats: 2 }, auth);
      expect(response.status).toBe(kind === 'user' ? 403 : 401);
      expect(response.body).toEqual({
        error: kind === 'user' ? 'Forbidden' : 'Unauthorized',
      });
      expect(await readEvent(event.id)).toEqual({ ...event, bookings: [] });
    },
  );

  it.each([
    {},
    { seats: 0 },
    { seats: -1 },
    { seats: 2.5 },
    { seats: '2' },
    { seats: null },
    { seats: true },
    { seats: 2147483648 },
    { seats: 1, availableSeats: 3 },
  ])('rejects %j', async (body) => {
    const event = await createEvent();
    const response = await add(event.id, body);
    expect(response.status).toBe(400);
    expect(await readEvent(event.id)).toEqual({ ...event, bookings: [] });
  });

  it('rejects malformed event IDs', async () => {
    expect((await add('broken', { seats: 1 })).status).toBe(400);
  });
  it('returns a JSON not-found error for a missing event', async () => {
    const res = await add(randomUUID(), { seats: 1 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Event not found.' });
  });

  it('reopens sold-out inventory and preserves event details and booking history', async () => {
    const event = await createEvent(0);
    const booking = await prisma.booking.create({
      data: {
        userId: user.id,
        eventId: event.id,
        tickets: 2,
        totalPrice: '399.90',
      },
    });
    const response = await add(event.id, { seats: 7 });
    expect(response.status).toBe(200);
    const { id, name, eventCode, dateTime, venue, category } = event;
    expect(response.body).toEqual({
      event: {
        id,
        name,
        eventCode,
        venue,
        category,
        dateTime: dateTime.toISOString(),
        ticketPrice: '199.95',
        availableSeats: 7,
      },
    });
    expect(await readEvent(id)).toEqual({
      ...event,
      updatedAt: expect.any(Date),
      availableSeats: 7,
      bookings: [booking],
    });
  });

  it('allows only one increment when two race for the final integer slot', async () => {
    const event = await createEvent(2147483646);
    expect(
      (
        await race([add(event.id, { seats: 1 }), add(event.id, { seats: 1 })])
      ).sort(),
    ).toEqual([200, 409]);
    expect((await readEvent(event.id)).availableSeats).toBe(2147483647);
  });

  it('retains every concurrent addition', async () => {
    const event = await createEvent(3);
    expect(
      await race([1, 4, 8].map((seats) => add(event.id, { seats }))),
    ).toEqual([200, 200, 200]);
    expect((await readEvent(event.id)).availableSeats).toBe(16);
  });

  it('preserves the net inventory across a simultaneous booking and addition', async () => {
    const event = await createEvent(3);
    const buy = request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', user.auth)
      .send({ tickets: 2 });
    expect(await race([add(event.id, { seats: 5 }), buy])).toEqual([200, 201]);
    const saved = await readEvent(event.id);
    expect(saved.availableSeats).toBe(6);
    expect(saved.bookings).toMatchObject([
      { tickets: 2, userId: user.id, status: 'CONFIRMED' },
    ]);
  });
});
