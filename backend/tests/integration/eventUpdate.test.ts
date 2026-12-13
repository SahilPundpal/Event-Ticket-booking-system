import { randomBytes, randomUUID } from 'node:crypto';
import { argon2id, hash } from 'argon2';
import { SignJWT } from 'jose';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Role } from '../../src/generated/prisma/enums.js';
import { prisma } from '../../src/prisma.js';

const secret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', secret);
const { app } = await import('../../src/app.js');
const { verifyAccessToken } = await import('../../src/auth/jwt.js');

const userIds: string[] = [];
const eventIds = new Set<string>();
const bookingIds: string[] = [];
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);

async function loginAs(role: Role) {
  const email = `event-update-${randomUUID()}@example.com`;
  const password = randomBytes(32).toString('hex');
  const { id } = await prisma.user.create({
    data: {
      name: 'Event Update Test',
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

async function eventFixture(availableSeats = 80) {
  const marker = randomUUID();
  const original = await prisma.event.create({
    data: {
      eventCode: `ORIGINAL-${marker}`,
      name: `Morning Show ${marker}`,
      venue: 'Pune Theatre',
      category: 'Drama',
      dateTime: daysFromNow(7),
      ticketPrice: '249.95',
      availableSeats,
    },
  });
  eventIds.add(original.id);

  const input = {
    eventCode: `UPDATED-${marker}`,
    name: `Evening Show ${marker}`,
    venue: 'Mumbai Arena',
    category: 'Concert',
    dateTime: daysFromNow(14).toISOString(),
    ticketPrice: 1999.99,
  };

  // Look for accidental inserts too, without counting other suites' events.
  async function rows() {
    const events = await prisma.event.findMany({
      where: {
        OR: [
          { id: original.id },
          { eventCode: { in: [original.eventCode, input.eventCode] } },
          { name: { in: [original.name, input.name] } },
        ],
      },
    });
    for (const { id } of events) eventIds.add(id);
    return events;
  }

  return { original, input, rows };
}

type Fixture = Awaited<ReturnType<typeof eventFixture>>;

function put(id: string, body: object | undefined, token?: string) {
  const call = request(app).put(`/api/events/${id}`);
  if (token !== undefined) call.set('Authorization', `Bearer ${token}`);
  return call.send(body);
}

async function expectRejected(
  target: Fixture,
  response: Response,
  status: 400 | 401 | 403 | 404 | 409,
) {
  expect(await target.rows()).toEqual([target.original]);
  expect(response.status).toBe(status);
  expect(response.type).toBe('application/json');
  const { error } = z
    .strictObject({ error: z.string().trim().min(1) })
    .parse(response.body);
  if (status === 401) expect(error).toBe('Unauthorized');
  if (status === 403) expect(error).toBe('Forbidden');
  if (status === 404) expect(error).toMatch(/not found|does not exist/i);
  if (status === 409) {
    expect(error).toMatch(/event\s*code/i);
    expect(error).toMatch(/already|exists|duplicate|taken|in use|conflict/i);
  }
}

describe('PUT /api/events/:id', () => {
  let admin: Awaited<ReturnType<typeof loginAs>>;
  let user: Awaited<ReturnType<typeof loginAs>>;

  beforeAll(async () => {
    admin = await loginAs('ADMIN');
    user = await loginAs('USER');
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    const [bookings, events, users] = await prisma.$transaction([
      prisma.booking.deleteMany({ where: { id: { in: bookingIds } } }),
      prisma.event.deleteMany({ where: { id: { in: [...eventIds] } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
    expect(bookings.count).toBe(bookingIds.length);
    expect(events.count).toBe(eventIds.size);
    expect(users.count).toBe(userIds.length);
  }, 30_000);

  async function expectDenied(status: 401 | 403, token?: string) {
    const target = await eventFixture();
    const response = await put(target.original.id, target.input, token);
    await expectRejected(target, response, status);
  }

  it('rejects a missing token without changing the event', async () => {
    await expectDenied(401);
  });

  it('rejects an invalid JWT without changing the event', async () => {
    await expectDenied(401, 'not-a-jwt');
  });

  it('rejects an expired ADMIN token without changing the event', async () => {
    const exp = Math.floor(Date.now() / 1000) - 120;
    const expired = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(admin.id)
      .setIssuedAt(exp - 3600)
      .setExpirationTime(exp)
      .sign(Buffer.from(secret));
    await expectDenied(401, expired);
  });

  it('forbids an authenticated USER without changing the event', async () => {
    await expectDenied(403, user.token);
  });

  async function expectUpdated(target: Fixture, input = target.input) {
    const { original } = target;
    const response = await put(original.id, input, admin.token);
    const rows = await target.rows();
    expect(response.status).toBe(200);
    expect(response.type).toBe('application/json');

    const details = {
      id: original.id,
      eventCode: input.eventCode.trim(),
      name: input.name.trim(),
      venue: input.venue.trim(),
      category: input.category.trim(),
      availableSeats: original.availableSeats,
    };
    const dateTime = new Date(input.dateTime);
    const ticketPrice = String(input.ticketPrice);
    expect(response.body).toEqual({
      event: { ...details, dateTime: dateTime.toISOString(), ticketPrice },
    });
    expect(rows).toHaveLength(1);
    const [saved] = rows;
    expect(saved).toMatchObject({
      ...details,
      dateTime,
      createdAt: original.createdAt,
    });
    expect(saved.ticketPrice.equals(ticketPrice)).toBe(true);
  }

  it('lets an ADMIN replace all six details with a unique code on just the targeted event', async () => {
    const target = await eventFixture();
    const other = await eventFixture();
    await expectUpdated(target);
    expect(await other.rows()).toEqual([other.original]);
  });

  it('allows retaining the original event code', async () => {
    const target = await eventFixture();
    await expectUpdated(target, {
      ...target.input,
      eventCode: target.original.eventCode,
    });
  });

  it('permits a code differing only in case from another event code', async () => {
    const target = await eventFixture();
    const other = await eventFixture();
    await expectUpdated(target, {
      ...target.input,
      eventCode: other.original.eventCode.toLowerCase(),
    });
    expect(await other.rows()).toEqual([other.original]);
  });

  it('trims all text fields and returns an offset timestamp in UTC', async () => {
    const target = await eventFixture();
    const { input } = target;
    await expectUpdated(target, {
      ...input,
      eventCode: `  ${input.eventCode}  `,
      name: `  ${input.name}  `,
      venue: `  ${input.venue}  `,
      category: `  ${input.category}  `,
      dateTime: input.dateTime.replace('Z', '+05:30'),
    });
  });

  it.each([0, 9_999_999_999.99])(
    'persists the exact ticket price %s',
    async (ticketPrice) => {
      const target = await eventFixture();
      await expectUpdated(target, { ...target.input, ticketPrice });
    },
  );

  it('allows a valid past date', async () => {
    const target = await eventFixture();
    await expectUpdated(target, {
      ...target.input,
      dateTime: daysFromNow(-7).toISOString(),
    });
  });

  it('updates a sold-out event without restoring seats', async () => {
    await expectUpdated(await eventFixture(0));
  });

  it('preserves the same public state on an identical second PUT', async () => {
    const target = await eventFixture();
    await expectUpdated(target);
    await expectUpdated(target);
  });

  it('preserves booking totals, tickets, statuses and links when the event price changes', async () => {
    const target = await eventFixture();
    const { id: eventId, ticketPrice } = target.original;
    const booking = { eventId, userId: user.id, bookedAt: daysFromNow(-2) };
    const previous = await prisma.booking.createManyAndReturn({
      data: [
        {
          ...booking,
          tickets: 2,
          totalPrice: ticketPrice.mul(2),
          status: 'CONFIRMED',
        },
        {
          ...booking,
          tickets: 3,
          totalPrice: ticketPrice.mul(3),
          status: 'CANCELLED',
          cancelledAt: daysFromNow(-1),
        },
      ],
    });
    bookingIds.push(...previous.map(({ id }) => id));
    expect(previous).toHaveLength(2);
    await expectUpdated(target);
    const current = await prisma.booking.findMany({ where: { eventId } });
    expect(current).toHaveLength(previous.length);
    expect(current).toEqual(expect.arrayContaining(previous));
  });

  it('rejects a malformed event UUID', async () => {
    const target = await eventFixture();
    const response = await put('not-a-uuid', target.input, admin.token);
    await expectRejected(target, response, 400);
  });

  it('returns a JSON 404 for a missing UUID without inserting an event', async () => {
    const target = await eventFixture();
    const id = randomUUID();
    const missing = () => prisma.event.findUnique({ where: { id } });
    expect(await missing()).toBeNull();
    const response = await put(id, target.input, admin.token);
    const inserted = await missing();
    if (inserted) eventIds.add(inserted.id);
    expect(inserted).toBeNull();
    await expectRejected(target, response, 404);
  });

  it.each(['exact', 'padded'])(
    'rejects a duplicate code (%s) and preserves both events',
    async (variant) => {
      const target = await eventFixture();
      const other = await eventFixture();
      const code = other.original.eventCode;
      const eventCode = variant === 'exact' ? code : `  ${code}  `;
      const response = await put(
        target.original.id,
        { ...target.input, eventCode },
        admin.token,
      );
      expect(await other.rows()).toEqual([other.original]);
      await expectRejected(target, response, 409);
    },
  );

  it.each([
    ['request body', undefined],
    ['JSON object', {}],
  ] as const)('rejects an empty %s', async (_, body) => {
    const target = await eventFixture();
    const response = await put(target.original.id, body, admin.token);
    await expectRejected(target, response, 400);
  });

  async function expectInvalid(changes: object) {
    const target = await eventFixture();
    const response = await put(
      target.original.id,
      { ...target.input, ...changes },
      admin.token,
    );
    await expectRejected(target, response, 400);
  }

  const textFields = ['eventCode', 'name', 'venue', 'category'];
  const requiredFields = [...textFields, 'dateTime', 'ticketPrice'];
  it.each(requiredFields)('rejects missing %s', async (field) => {
    await expectInvalid({ [field]: undefined });
  });

  it.each(requiredFields)('rejects null %s', async (field) => {
    await expectInvalid({ [field]: null });
  });

  it.each(textFields)('rejects empty %s', async (field) => {
    await expectInvalid({ [field]: '' });
  });

  it.each(textFields)('rejects whitespace-only %s', async (field) => {
    await expectInvalid({ [field]: '  \t ' });
  });

  it.each([
    ['eventCode', 123],
    ['name', false],
    ['venue', ['Pune']],
    ['category', { name: 'Music' }],
    ['dateTime', Date.now()],
    ['ticketPrice', true],
  ] as const)('rejects an incorrect type for %s', async (field, value) => {
    await expectInvalid({ [field]: value });
  });

  const invalid: [string, object][] = [
    ['an invalid timestamp', { dateTime: 'not-a-timestamp' }],
    ['an impossible date', { dateTime: '2030-02-30T12:00:00Z' }],
    [
      'a timestamp without a timezone',
      { dateTime: daysFromNow(3).toISOString().slice(0, -1) },
    ],
    ['a negative price', { ticketPrice: -0.01 }],
    ['more than two decimal places', { ticketPrice: 12.345 }],
    ['a price above Decimal(12,2)', { ticketPrice: 10_000_000_000 }],
    ['a numeric price string', { ticketPrice: '1999.99' }],
    ['a client-controlled id', { id: randomUUID() }],
    ['seat inventory changes', { availableSeats: 999 }],
    [
      'a client-controlled createdAt',
      { createdAt: daysFromNow(-7).toISOString() },
    ],
    [
      'a client-controlled updatedAt',
      { updatedAt: daysFromNow(-1).toISOString() },
    ],
    ['a bookings field', { bookings: [] }],
    ['an unexpected field', { description: 'Extra detail' }],
  ];
  it.each(invalid)('rejects %s', async (_, changes) => {
    await expectInvalid(changes);
  });
});
