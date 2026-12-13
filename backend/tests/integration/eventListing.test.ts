import { randomBytes, randomUUID } from 'node:crypto';
import { argon2id, hash } from 'argon2';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Event, Role } from '../../src/generated/prisma/client.js';
import { prisma } from '../../src/prisma.js';

const secret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', secret);
const { app } = await import('../../src/app.js');
const { verifyAccessToken } = await import('../../src/auth/jwt.js');

const publicEvent = z.strictObject({
  id: z.uuid(),
  eventCode: z.string(),
  name: z.string(),
  venue: z.string(),
  category: z.string(),
  dateTime: z.iso.datetime(),
  ticketPrice: z.string(),
  availableSeats: z.int(),
});
const listing = z.strictObject({ events: z.array(publicEvent) });

const userIds: string[] = [];
const eventIds: string[] = [];
const prefix = `LIST-${randomUUID()}`;
const code = (label: string) => `${prefix}-${label}`;

async function loginAs(role: Role) {
  const email = `event-listing-${randomUUID()}@example.com`;
  const password = randomBytes(32).toString('hex');
  const { id } = await prisma.user.create({
    data: {
      name: 'Event Listing Test',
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
  const token: string = response.body.token;
  expect(typeof token).toBe('string');
  expect(await verifyAccessToken(token)).toEqual({ id, role });
  return { id, token };
}

function getEvents(token?: string) {
  const call = request(app).get('/api/events');
  if (token !== undefined) call.set('Authorization', `Bearer ${token}`);
  return call;
}

async function expectUnauthorized(token?: string) {
  const response = await getEvents(token);
  expect(response.status).toBe(401);
  expect(response.type).toBe('application/json');
  expect(response.body).toEqual({ error: 'Unauthorized' });
}

async function listedEvents(token: string) {
  const response = await getEvents(token);
  expect(response.status).toBe(200);
  expect(response.type).toBe('application/json');
  const { events } = listing.parse(response.body);
  // Keep the API's ordering, even when other suites create events concurrently.
  return events.filter((event) => eventIds.includes(event.id));
}

function readFixtures() {
  return prisma.event.findMany({
    where: { id: { in: eventIds } },
    orderBy: { id: 'asc' },
  });
}

describe('GET /api/events', () => {
  let user: Awaited<ReturnType<typeof loginAs>>;
  let admin: Awaited<ReturnType<typeof loginAs>>;
  let referenceTime: number;
  let persisted: Event[];

  beforeAll(async () => {
    user = await loginAs('USER');
    admin = await loginAs('ADMIN');
    referenceTime = Date.now();

    const event = (label: string, days: number) => ({
      eventCode: code(label),
      name: `Pune Music Festival ${label}`,
      venue: 'Pune',
      category: 'Concert',
      dateTime: new Date(referenceTime + days * 86_400_000),
      ticketPrice: 1499.95,
      availableSeats: 100,
    });

    // Deliberately insert out of time order and reverse the tied codes.
    const created = await prisma.event.createManyAndReturn({
      data: [
        { ...event('SOLD', 21), availableSeats: 0 },
        event('TIE-B', 14),
        event('PAST', -7),
        event('TIE-A', 14),
        { ...event('FREE', 7), ticketPrice: 0 },
        event('NOW', 0),
      ],
      select: { id: true },
    });
    eventIds.push(...created.map(({ id }) => id));

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(event('ADMIN', 28));
    expect(response.status).toBe(201);
    // Cleanup IDs come from the database, never from the API under test.
    const posted = await prisma.event.findUniqueOrThrow({
      where: { eventCode: code('ADMIN') },
      select: { id: true },
    });
    eventIds.push(posted.id);
    expect(response.body.event.id).toBe(posted.id);
    persisted = await readFixtures();
    expect(persisted).toHaveLength(7);
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    const [events, users] = await prisma.$transaction([
      prisma.event.deleteMany({ where: { id: { in: eventIds } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
    expect(events.count).toBe(eventIds.length);
    expect(users.count).toBe(userIds.length);
  });

  it('rejects an unauthenticated request', async () => {
    await expectUnauthorized();
  });

  it('rejects an invalid JWT', async () => {
    await expectUnauthorized('not-a-jwt');
  });

  it('rejects an expired JWT', async () => {
    const exp = Math.floor(Date.now() / 1000) - 120;
    const expired = await new SignJWT({ role: 'USER' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuedAt(exp - 3600)
      .setExpirationTime(exp)
      .sign(Buffer.from(secret));
    await expectUnauthorized(expired);
  });

  it.each(['USER', 'ADMIN'] as const)(
    'returns all upcoming events to an authenticated %s',
    async (role) => {
      const events = await listedEvents(
        role === 'USER' ? user.token : admin.token,
      );
      const futureIds = persisted
        .filter((row) => row.dateTime.getTime() > referenceTime)
        .map(({ id }) => id);
      expect(events.map(({ id }) => id).sort()).toEqual(futureIds.sort());
    },
  );

  it('excludes past events', async () => {
    const events = await listedEvents(user.token);
    const codes = events.map((event) => event.eventCode);
    expect(codes).toContain(code('ADMIN'));
    expect(codes).not.toContain(code('PAST'));
  });

  it('excludes an event exactly at the current instant', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(referenceTime);
      const codes = (await listedEvents(user.token)).map(
        (event) => event.eventCode,
      );
      expect(codes).toContain(code('FREE'));
      expect(codes).not.toContain(code('NOW'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('orders the upcoming events by ascending dateTime', async () => {
    const events = await listedEvents(user.token);
    const expected = persisted
      .map((event) => event.dateTime.getTime())
      .filter((time) => time > referenceTime)
      .sort((a, b) => a - b);
    expect(events.map((event) => Date.parse(event.dateTime))).toEqual(expected);
  });

  it('orders identical timestamps by ascending eventCode', async () => {
    const events = await listedEvents(user.token);
    const tied = events
      .map((event) => event.eventCode)
      .filter((value) => value.startsWith(code('TIE-')));
    expect(tied).toEqual([code('TIE-A'), code('TIE-B')]);
  });

  it('includes free events', async () => {
    const events = await listedEvents(user.token);
    expect(
      events.find((event) => event.eventCode === code('FREE'))?.ticketPrice,
    ).toBe('0');
  });

  it('includes sold-out events', async () => {
    const events = await listedEvents(user.token);
    expect(
      events.find((event) => event.eventCode === code('SOLD'))?.availableSeats,
    ).toBe(0);
  });

  it('returns each upcoming event exactly once', async () => {
    const ids = (await listedEvents(user.token)).map((event) => event.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows a USER the event created via the ADMIN endpoint', async () => {
    const events = await listedEvents(user.token);
    expect(events.map((event) => event.eventCode)).toContain(code('ADMIN'));
  });

  it('returns only public fields with persisted IDs, ISO times, exact decimal strings and seat counts', async () => {
    const events = await listedEvents(user.token);
    const expected = persisted
      .filter((event) => event.dateTime.getTime() > referenceTime)
      .map((row) => ({
        id: row.id,
        eventCode: row.eventCode,
        name: row.name,
        venue: row.venue,
        category: row.category,
        dateTime: row.dateTime.toISOString(),
        ticketPrice: row.ticketPrice.toString(),
        availableSeats: row.availableSeats,
      }));
    expect(events).toHaveLength(expected.length);
    expect(events).toEqual(expect.arrayContaining(expected));
  });

  it('leaves the persisted events unchanged', async () => {
    const response = await getEvents(user.token);
    expect(await readFixtures()).toEqual(persisted);
    expect(response.status).toBe(200);
  });
});
