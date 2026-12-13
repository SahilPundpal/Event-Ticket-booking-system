import { randomBytes, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { argon2id, hash } from 'argon2';
import { SignJWT } from 'jose';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Event, Role } from '../../src/generated/prisma/client.js';
import { prisma } from '../../src/prisma.js';

const secret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', secret);
const { app } = await import('../../src/app.js');
const { verifyAccessToken } = await import('../../src/auth/jwt.js');

const maxInt = 2_147_483_647;
const password = randomBytes(32).toString('hex');
const passwordHash = await hash(password, { type: argon2id });
const userIds: string[] = [];
const eventIds: string[] = [];
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);

type Buyer = { id: string; token: string };
let user: Buyer;
let peer: Buyer;
let admin: Buyer;

async function loginAs(role: Role): Promise<Buyer> {
  const email = `booking-${randomUUID()}@example.com`;
  const { id } = await prisma.user.create({
    data: { name: 'Booking Test', email, passwordHash, role },
    select: { id: true },
  });
  userIds.push(id);
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password });
  expect(response.status).toBe(200);
  const token = z.string().min(1).parse(response.body.token);
  expect(await verifyAccessToken(token)).toEqual({ id, role });
  return { id, token };
}

beforeAll(async () => {
  user = await loginAs('USER');
  peer = await loginAs('USER');
  admin = await loginAs('ADMIN');
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  // Discover even writes made before a failed assertion, without trusting response IDs.
  const owned = await prisma.booking.findMany({
    where: { eventId: { in: eventIds }, userId: { in: userIds } },
    select: { id: true },
  });
  const events = { id: { in: eventIds } };
  const users = { id: { in: userIds } };
  const [bookings] = await prisma.$transaction([
    prisma.booking.deleteMany({
      where: { id: { in: owned.map(({ id }) => id) } },
    }),
    prisma.event.deleteMany({ where: events }),
    prisma.user.deleteMany({ where: users }),
  ]);
  expect(bookings.count).toBe(owned.length);
  expect(await prisma.event.count({ where: events })).toBe(0);
  expect(await prisma.user.count({ where: users })).toBe(0);
}, 60_000);

async function eventFixture({
  seats = 8,
  price = '1499.95',
  dateTime = daysFromNow(7),
  history = false,
} = {}) {
  const marker = randomUUID();
  const event = await prisma.event.create({
    data: {
      eventCode: `BOOK-${marker}`,
      name: `Festival ${marker}`,
      venue: 'Pune Arena',
      category: 'Concert',
      dateTime,
      ticketPrice: price,
      availableSeats: seats,
      bookings: history
        ? {
            create: {
              userId: peer.id,
              tickets: 2,
              totalPrice: '199.90',
              bookedAt: daysFromNow(-10),
            },
          }
        : undefined,
    },
    include: { bookings: true },
  });
  eventIds.push(event.id);
  expect(event.bookings).toHaveLength(history ? 1 : 0);
  return event;
}

function readEvent(id: string) {
  return prisma.event.findUniqueOrThrow({
    where: { id },
    include: { bookings: true },
  });
}

function readUsers() {
  return prisma.user.findMany({
    where: { id: { in: userIds } },
    orderBy: { id: 'asc' },
  });
}

function post(id: string, body: object | undefined, token?: string) {
  const call = request(app).post(`/api/events/${id}/book`);
  if (token !== undefined) call.set('Authorization', `Bearer ${token}`);
  return call.send(body);
}

function expectError(response: Response, status: 400 | 401 | 404 | 409) {
  expect(response.status).toBe(status);
  expect(response.type).toBe('application/json');
  const { error } = z
    .strictObject({ error: z.string().trim().min(1) })
    .parse(response.body);
  const internal =
    /prisma|postgres|foreign key|constraint|_fkey|\bP\d{4}\b|\n\s*at\s|eyJ[\w-]+\.|password/i;
  expect(internal.test(error) || error.includes(secret)).toBe(false);
  if (status === 401) expect(error).toBe('Unauthorized');
  if (status === 404) expect(error).toMatch(/not found|does not exist/i);
  return error;
}

async function expectRejected(
  event: Awaited<ReturnType<typeof readEvent>>,
  response: Response,
  status: 400 | 401 | 404 | 409,
) {
  expect(await readEvent(event.id)).toEqual(event);
  return expectError(response, status);
}

const receipt = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  eventId: z.uuid(),
  tickets: z.int().positive(),
  totalPrice: z.string().regex(/^\d+\.\d{2}$/),
  status: z.literal('CONFIRMED'),
  bookedAt: z.iso.datetime(),
});
type Receipt = z.infer<typeof receipt>;

function expectCreated(
  response: Response,
  event: Event,
  buyer: Buyer,
  tickets: number,
  totalPrice: string,
) {
  expect(response.status).toBe(201);
  expect(response.type).toBe('application/json');
  const { booking } = z.strictObject({ booking: receipt }).parse(response.body);
  expect(booking).toMatchObject({
    userId: buyer.id,
    eventId: event.id,
    tickets,
    totalPrice,
  });
  return booking;
}

// Compare the whole set of receipts with independently loaded rows, in any order.
async function expectPersisted(event: Event, receipts: Receipt[]) {
  const saved = await readEvent(event.id);
  expect(saved.bookings).toHaveLength(receipts.length);
  expect(new Set(receipts.map(({ id }) => id)).size).toBe(receipts.length);
  for (const row of saved.bookings) {
    expect(row.cancelledAt).toBeNull();
    expect(receipts).toContainEqual({
      id: row.id,
      userId: row.userId,
      eventId: row.eventId,
      tickets: row.tickets,
      totalPrice: row.totalPrice.toFixed(2),
      status: row.status,
      bookedAt: row.bookedAt.toISOString(),
    });
  }
  const booked = saved.bookings.reduce((sum, row) => sum + row.tickets, 0);
  expect(saved.availableSeats).toBeGreaterThanOrEqual(0);
  expect(saved.availableSeats + booked).toBe(event.availableSeats);
  return saved;
}

async function book(
  event: Event,
  buyer: Buyer,
  tickets: number,
  totalPrice: string,
) {
  const response = await post(event.id, { tickets }, buyer.token);
  return expectCreated(response, event, buyer, tickets, totalPrice);
}

describe('POST /api/events/:id/book', () => {
  it.each([
    ['missing', undefined],
    ['invalid', 'not-a-jwt'],
  ] as const)(
    'rejects requests with %s authentication without changing seats or history',
    async (_, token) => {
      const event = await eventFixture({ history: true });
      await expectRejected(
        event,
        await post(event.id, { tickets: 1 }, token),
        401,
      );
    },
  );

  it('rejects an expired JWT without changing seats or history', async () => {
    const event = await eventFixture({ history: true });
    const exp = Math.floor(Date.now() / 1000) - 120;
    const expired = await new SignJWT({ role: 'USER' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuedAt(exp - 3600)
      .setExpirationTime(exp)
      .sign(Buffer.from(secret));
    await expectRejected(
      event,
      await post(event.id, { tickets: 1 }, expired),
      401,
    );
  });

  it('books one future ticket for a USER and preserves unrelated users, events and bookings', async () => {
    const event = await eventFixture();
    const other = await eventFixture({ history: true });
    const users = await readUsers();
    const result = await book(event, user, 1, '1499.95');
    await expectPersisted(event, [result]);
    expect(await readEvent(other.id)).toEqual(other);
    // Keep even synthetic password hashes out of assertion diffs.
    expect(isDeepStrictEqual(await readUsers(), users)).toBe(true);
  });

  it('allows an ADMIN to book multiple tickets', async () => {
    const event = await eventFixture();
    await expectPersisted(event, [await book(event, admin, 2, '2999.90')]);
  });

  it('permits independent bookings by the same user while seats remain', async () => {
    const event = await eventFixture();
    const first = await book(event, user, 1, '1499.95');
    await expectPersisted(event, [first]);
    const second = await book(event, user, 2, '2999.90');
    await expectPersisted(event, [first, second]);
  });

  const invalid: [string, object | undefined][] = [
    ['a missing request body', undefined],
    ['an empty object', {}],
    ['a missing tickets field', { quantity: 2 }],
    ['zero tickets', { tickets: 0 }],
    ['negative tickets', { tickets: -1 }],
    ['fractional tickets', { tickets: 1.5 }],
    ['a numeric string', { tickets: '2' }],
    ['an empty string', { tickets: '' }],
    ['null tickets', { tickets: null }],
    ['true', { tickets: true }],
    ['false', { tickets: false }],
    ['a ticket array', { tickets: [2] }],
    ['a ticket object', { tickets: { count: 2 } }],
    ['an array body', [{ tickets: 2 }]],
    ['PostgreSQL integer overflow', { tickets: maxInt + 1 }],
    ['an unsafe integer', { tickets: Number.MAX_SAFE_INTEGER + 1 }],
    ['an unexpected field', { tickets: 1, notes: 'Extra' }],
  ];
  it.each(invalid)(
    'rejects %s without changing seats or history',
    async (_, body) => {
      const event = await eventFixture({ history: true });
      await expectRejected(event, await post(event.id, body, user.token), 400);
    },
  );

  const protectedFields: [string, string | number][] = [
    ['totalPrice', 0],
    ['ticketPrice', 0],
    ['status', 'CANCELLED'],
    ['bookedAt', daysFromNow(-3).toISOString()],
    ['id', randomUUID()],
    ['role', 'ADMIN'],
    ['availableSeats', 100],
  ];
  it.each(protectedFields)(
    'rejects a client-controlled %s',
    async (field, value) => {
      const event = await eventFixture({ history: true });
      const response = await post(
        event.id,
        { tickets: 1, [field]: value },
        user.token,
      );
      await expectRejected(event, response, 400);
    },
  );

  it('rejects a userId override targeting another account', async () => {
    const event = await eventFixture({ history: true });
    const response = await post(
      event.id,
      { tickets: 1, userId: peer.id },
      user.token,
    );
    await expectRejected(event, response, 400);
  });

  it('rejects an eventId override without affecting either event', async () => {
    const event = await eventFixture({ history: true });
    const other = await eventFixture({ history: true });
    const response = await post(
      event.id,
      { tickets: 1, eventId: other.id },
      user.token,
    );
    expect(await readEvent(other.id)).toEqual(other);
    await expectRejected(event, response, 400);
  });

  it.each(['malformed', 'nonexistent', 'deleted'])(
    'rejects a %s event ID',
    async (kind) => {
      const other = await eventFixture({ history: true });
      let id = 'not-a-uuid';
      if (kind === 'nonexistent') id = randomUUID();
      if (kind === 'deleted') {
        id = (await eventFixture()).id;
        const deleted = await request(app)
          .delete(`/api/events/${id}`)
          .set('Authorization', `Bearer ${admin.token}`);
        expect(deleted.status).toBe(204);
      }
      if (kind !== 'malformed') {
        expect(await prisma.event.findUnique({ where: { id } })).toBeNull();
      }
      const userBookings = () =>
        prisma.booking.findMany({
          where: { userId: user.id },
          orderBy: { id: 'asc' },
        });
      const before = await userBookings();
      const response = await post(id, { tickets: 1 }, user.token);
      expect(await userBookings()).toEqual(before);
      await expectRejected(other, response, kind === 'malformed' ? 400 : 404);
    },
  );

  it.each(['in the past', 'exactly now'])(
    'rejects an event starting %s',
    async (when) => {
      const now = new Date();
      const dateTime = when === 'exactly now' ? now : daysFromNow(-7);
      const event = await eventFixture({ dateTime, history: true });
      let response: Response;
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(now);
        response = await post(event.id, { tickets: 1 }, user.token);
      } finally {
        vi.useRealTimers();
      }
      const error = await expectRejected(event, response, 409);
      expect(error).toMatch(/start|past|upcoming|future|closed|ended|begun/i);
    },
  );

  it.each([
    [3, 5],
    [0, 1],
  ])(
    'refuses partial fulfilment with %i seats and %i requested',
    async (seats, tickets) => {
      const event = await eventFixture({ seats, history: true });
      const response = await post(event.id, { tickets }, user.token);
      const error = await expectRejected(event, response, 409);
      expect(error).toMatch(/seats?|sold out|inventory|tickets?/i);
    },
  );

  it('books all remaining seats and rejects a later request without changing the first booking', async () => {
    const event = await eventFixture({ seats: 2 });
    const first = await book(event, user, 2, '2999.90');
    const soldOut = await expectPersisted(event, [first]);
    expect(soldOut.availableSeats).toBe(0);
    const response = await post(event.id, { tickets: 1 }, peer.token);
    await expectRejected(soldOut, response, 409);
  });

  // Literal totals avoid rounding a 22-digit result in the expected-value calculation.
  it.each([
    ['0.00', 4, '0.00'],
    ['0.10', 3, '0.30'],
    ['1499.95', 2, '2999.90'],
    ['9999999999.99', 1, '9999999999.99'],
    ['0.01', maxInt, '21474836.47'],
    ['9999999999.99', maxInt, '21474836469978525163.53'],
  ] as const)(
    'charges %s times %i exactly as %s',
    async (price, tickets, total) => {
      const event = await eventFixture({ price, seats: maxInt });
      await expectPersisted(event, [await book(event, user, tickets, total)]);
    },
  );

  it('preserves the booking total after an ADMIN changes the event price', async () => {
    const event = await eventFixture();
    const result = await book(event, user, 2, '2999.90');
    const before = await expectPersisted(event, [result]);
    const { eventCode, name, venue, category, dateTime } = event;
    const update = await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ eventCode, name, venue, category, dateTime, ticketPrice: 99.99 });
    expect(update.status).toBe(200);
    const after = await readEvent(event.id);
    expect(after.ticketPrice.equals('99.99')).toBe(true);
    expect(after.bookings).toEqual(before.bookings);
    expect(after.availableSeats).toBe(before.availableSeats);
  });

  it('rejects a valid JWT for a deleted user without leaving a booking or decrementing seats', async () => {
    const former = await loginAs('USER');
    await prisma.user.delete({
      where: { id: former.id },
      select: { id: true },
    });
    expect(await verifyAccessToken(former.token)).toEqual({
      id: former.id,
      role: 'USER',
    });
    const event = await eventFixture();
    const other = await eventFixture({ history: true });
    const users = await readUsers();
    const response = await post(event.id, { tickets: 2 }, former.token);
    expect(await readEvent(other.id)).toEqual(other);
    expect(isDeepStrictEqual(await readUsers(), users)).toBe(true);
    await expectRejected(event, response, 401);
  });

  describe('concurrent requests', { timeout: 90_000 }, () => {
    type Attempt = { event: Event; buyer: Buyer; tickets: number };

    async function compete(attempts: Attempt[], wins: number) {
      const outcomes = await Promise.allSettled(
        attempts.map(({ event, buyer, tickets }) =>
          post(event.id, { tickets }, buyer.token).timeout({
            deadline: 60_000,
          }),
        ),
      );
      const responses = outcomes.map((outcome) => {
        if (outcome.status === 'rejected')
          throw new Error('Concurrent booking request failed in transit.');
        return outcome.value;
      });
      const expected = attempts.map((_, i) => (i < wins ? 201 : 409));
      expect(responses.map(({ status }) => status).sort()).toEqual(expected);

      const receipts: Receipt[] = [];
      responses.forEach((response, i) => {
        if (response.status === 409) {
          expect(expectError(response, 409)).toMatch(
            /seats?|sold out|inventory|tickets?/i,
          );
          return;
        }
        const { event, buyer, tickets } = attempts[i];
        const total = event.ticketPrice.mul(tickets).toFixed(2);
        receipts.push(expectCreated(response, event, buyer, tickets, total));
      });
      return receipts;
    }

    // Scenario, initial seats, requests, tickets per request, successes, seats left.
    it.each([
      ['last seat', 1, 2, 1, 1, 0],
      ['competing groups', 5, 2, 3, 1, 2],
      ['ten requests for five seats', 5, 10, 1, 5, 0],
      ['five groups can all book', 10, 5, 2, 5, 0],
    ] as const)('%s', async (_, seats, requests, tickets, wins, remaining) => {
      const event = await eventFixture({ seats });
      const attempts = Array.from({ length: requests }, (_, i) => ({
        event,
        buyer: i % 2 === 0 ? user : peer,
        tickets,
      }));
      const receipts = await compete(attempts, wins);
      const saved = await expectPersisted(event, receipts);
      expect(saved.availableSeats).toBe(remaining);
    });

    it('books different events independently', async () => {
      const first = await eventFixture({ seats: 4, price: '29.95' });
      const second = await eventFixture({ seats: 8, price: '10.10' });
      const receipts = await compete(
        [
          { event: first, buyer: user, tickets: 1 },
          { event: second, buyer: peer, tickets: 3 },
        ],
        2,
      );
      for (const event of [first, second]) {
        await expectPersisted(
          event,
          receipts.filter((row) => row.eventId === event.id),
        );
      }
    });
  });
});
