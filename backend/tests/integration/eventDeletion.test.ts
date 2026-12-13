import { randomBytes, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { argon2id, hash } from 'argon2';
import { SignJWT } from 'jose';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  Prisma,
  type BookingStatus,
  type Role,
} from '../../src/generated/prisma/client.js';
import { prisma } from '../../src/prisma.js';

const secret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', secret);
const { app } = await import('../../src/app.js');
const { verifyAccessToken } = await import('../../src/auth/jwt.js');

const userIds: string[] = [];
const eventIds: string[] = [];
const bookingIds: string[] = [];
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);
const withBookings = { bookings: { orderBy: { id: 'asc' } } } as const;

async function loginAs(role: Role) {
  const email = `event-deletion-${randomUUID()}@example.com`;
  const password = randomBytes(32).toString('hex');
  const { id } = await prisma.user.create({
    data: {
      name: 'Event Deletion Test',
      email,
      passwordHash: await hash(password, { type: argon2id }),
      role,
    },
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

function readEvent(id: string) {
  return prisma.event.findUnique({ where: { id }, include: withBookings });
}

function readUsers() {
  return prisma.user.findMany({
    where: { id: { in: userIds } },
    orderBy: { id: 'asc' },
  });
}

function deleteEvent(id: string, token?: string) {
  const call = request(app).delete(`/api/events/${id}`);
  if (token !== undefined) call.set('Authorization', `Bearer ${token}`);
  return call;
}

describe('DELETE /api/events/:id', () => {
  let admin: Awaited<ReturnType<typeof loginAs>>;
  let user: Awaited<ReturnType<typeof loginAs>>;

  beforeAll(async () => {
    admin = await loginAs('ADMIN');
    user = await loginAs('USER');
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    const events = { id: { in: eventIds } };
    const [bookings, , users] = await prisma.$transaction([
      prisma.booking.deleteMany({ where: { id: { in: bookingIds } } }),
      prisma.event.deleteMany({ where: events }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
    expect(bookings.count).toBe(bookingIds.length);
    expect(users.count).toBe(userIds.length);
    // Successful DELETE requests have already removed some of the fixtures.
    expect(await prisma.event.count({ where: events })).toBe(0);
  }, 30_000);

  async function eventFixture(
    options: {
      ticketPrice?: number;
      availableSeats?: number;
      days?: number;
      statuses?: readonly BookingStatus[];
    } = {},
  ) {
    const marker = randomUUID();
    const {
      ticketPrice = 249.95,
      availableSeats = 80,
      days = 7,
      statuses = [],
    } = options;
    const bookings = statuses.map((status, index) => {
      const tickets = index + 2;
      return {
        userId: user.id,
        tickets,
        status,
        // The historical purchase price differs from today's ticket price.
        totalPrice: new Prisma.Decimal('199.95').mul(tickets),
        bookedAt: daysFromNow(-3 - index),
        cancelledAt: status === 'CANCELLED' ? daysFromNow(-1) : null,
      };
    });
    const event = await prisma.event.create({
      data: {
        eventCode: `DELETE-${marker}`,
        name: `Monsoon Festival ${marker}`,
        venue: 'Pune Arena',
        category: 'Concert',
        dateTime: daysFromNow(days),
        ticketPrice,
        availableSeats,
        bookings: bookings.length ? { create: bookings } : undefined,
      },
      include: withBookings,
    });
    eventIds.push(event.id);
    bookingIds.push(...event.bookings.map(({ id }) => id));
    expect(event.bookings).toHaveLength(statuses.length);
    return event;
  }

  function expectError(
    response: Response,
    status: 400 | 401 | 403 | 404 | 409,
  ) {
    expect(response.status).toBe(status);
    expect(response.type).toBe('application/json');
    const { error } = z
      .strictObject({ error: z.string().trim().min(1) })
      .parse(response.body);
    const internal =
      /prisma|postgres|foreign key|constraint|_fkey|\bP\d{4}\b|\n\s*at\s|eyJ[\w-]+\./i;
    expect(internal.test(error)).toBe(false);
    expect(
      [secret, admin.token, user.token].some((value) => error.includes(value)),
    ).toBe(false);
    if (status === 401) expect(error).toBe('Unauthorized');
    if (status === 403) expect(error).toBe('Forbidden');
    if (status === 404) expect(error).toMatch(/not found|does not exist/i);
    if (status === 409) {
      expect(error).toMatch(/\bbookings?\b/i);
      expect(error).toMatch(/event|delet|remov|exist|associated|linked/i);
    }
  }

  async function expectDenied(status: 401 | 403, token?: string) {
    const event = await eventFixture();
    const response = await deleteEvent(event.id, token);
    expect(await readEvent(event.id)).toEqual(event);
    expectError(response, status);
  }

  it('rejects a missing token and preserves the event', async () => {
    await expectDenied(401);
  });

  it('rejects an invalid JWT and preserves the event', async () => {
    await expectDenied(401, 'not-a-jwt');
  });

  it('rejects an expired ADMIN token and preserves the event', async () => {
    const exp = Math.floor(Date.now() / 1000) - 120;
    const expired = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(admin.id)
      .setIssuedAt(exp - 3600)
      .setExpirationTime(exp)
      .sign(Buffer.from(secret));
    await expectDenied(401, expired);
  });

  it('forbids an authenticated USER and preserves the event', async () => {
    await expectDenied(403, user.token);
  });

  async function expectDeleted(id: string) {
    const response = await deleteEvent(id, admin.token);
    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(await readEvent(id)).toBeNull();
  }

  it('lets an ADMIN delete only the targeted event and leaves users and other bookings unchanged', async () => {
    const target = await eventFixture();
    const other = await eventFixture();
    const booked = await eventFixture({ statuses: ['CONFIRMED'] });
    const users = await readUsers();
    expect(users).toHaveLength(2);

    await expectDeleted(target.id);
    expect(await readEvent(other.id)).toEqual(other);
    expect(await readEvent(booked.id)).toEqual(booked);
    // Compare complete users without printing password hashes in assertion diffs.
    expect(isDeepStrictEqual(await readUsers(), users)).toBe(true);
  });

  it.each([
    ['free', { ticketPrice: 0 }],
    ['sold-out', { availableSeats: 0 }],
    ['past', { days: -7 }],
  ] as const)('deletes a %s event without bookings', async (_, options) => {
    const event = await eventFixture(options);
    await expectDeleted(event.id);
  });

  it('rejects a malformed UUID without changing unrelated records', async () => {
    const other = await eventFixture({ statuses: ['CONFIRMED'] });
    const response = await deleteEvent('not-a-uuid', admin.token);
    expect(await readEvent(other.id)).toEqual(other);
    expectError(response, 400);
  });

  it('returns a JSON 404 for a nonexistent UUID and leaves unrelated records unchanged', async () => {
    const other = await eventFixture({ statuses: ['CANCELLED'] });
    const id = randomUUID();
    expect(await readEvent(id)).toBeNull();
    const response = await deleteEvent(id, admin.token);
    expect(await readEvent(other.id)).toEqual(other);
    expectError(response, 404);
  });

  it('returns a JSON 404 when deleting the same event again', async () => {
    const event = await eventFixture();
    const other = await eventFixture();
    await expectDeleted(event.id);
    const response = await deleteEvent(event.id, admin.token);
    expect(await readEvent(event.id)).toBeNull();
    expect(await readEvent(other.id)).toEqual(other);
    expectError(response, 404);
  });

  it.each([
    ['one confirmed booking', ['CONFIRMED']],
    ['one cancelled booking', ['CANCELLED']],
    ['multiple confirmed bookings', ['CONFIRMED', 'CONFIRMED']],
    ['confirmed and cancelled bookings', ['CONFIRMED', 'CANCELLED']],
  ] as const)(
    'protects the event, seats and history for %s',
    async (_, statuses) => {
      const target = await eventFixture({ statuses });
      const other = await eventFixture({ statuses: ['CONFIRMED'] });
      const response = await deleteEvent(target.id, admin.token);
      expect(await readEvent(target.id)).toEqual(target);
      expect(await readEvent(other.id)).toEqual(other);
      expectError(response, 409);
    },
  );

  it.each(['/api/events', '/api/events/search'])(
    'removes a previously visible event from GET %s',
    async (path) => {
      const event = await eventFixture();
      const query = path === '/api/events/search' ? { name: event.name } : {};
      async function visibleIds() {
        const response = await request(app)
          .get(path)
          .query(query)
          .set('Authorization', `Bearer ${user.token}`);
        expect(response.status).toBe(200);
        const { events } = z
          .object({ events: z.array(z.object({ id: z.uuid() })) })
          .parse(response.body);
        return events.map(({ id }) => id);
      }
      expect(await visibleIds()).toContain(event.id);
      await expectDeleted(event.id);
      expect(await visibleIds()).not.toContain(event.id);
    },
  );
});
