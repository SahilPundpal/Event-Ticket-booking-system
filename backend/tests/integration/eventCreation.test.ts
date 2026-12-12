import { randomBytes, randomUUID } from 'node:crypto';
import { argon2id, hash } from 'argon2';
import { SignJWT } from 'jose';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import { z } from 'zod';
import type { Role } from '../../src/generated/prisma/enums.js';
import { prisma } from '../../src/prisma.js';

const secret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', secret);
const { app } = await import('../../src/app.js');
const { verifyAccessToken } = await import('../../src/auth/jwt.js');

const userIds: string[] = [];

async function loginAs(role: Role) {
  const email = `event-creation-${randomUUID()}@example.com`;
  const password = randomBytes(32).toString('hex');
  const { id } = await prisma.user.create({
    data: {
      name: 'Event Creation Test',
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

async function eventFixture() {
  const marker = randomUUID();
  const input = {
    eventCode: `EVT-${marker}`,
    name: `Monsoon Sessions ${marker}`,
    venue: 'Pune Arts Centre',
    category: 'Live music',
    dateTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ticketPrice: 1499.95,
    availableSeats: 120,
  };

  // One marker survives even when the test omits or corrupts the other field.
  const where = { OR: [{ eventCode: input.eventCode }, { name: input.name }] };
  const events = () => prisma.event.findMany({ where });
  expect(await prisma.event.count({ where })).toBe(0);
  onTestFinished(async () => {
    for (const { id } of await events()) {
      await prisma.event.delete({ where: { id } });
    }
  });
  return { input, events };
}

function postEvent(body: object, token?: string) {
  const call = request(app).post('/api/events');
  if (token !== undefined) call.set('Authorization', `Bearer ${token}`);
  return call.send(body);
}

async function expectRejected(
  status: 400 | 401 | 403,
  token?: string,
  changes: object = {},
) {
  const { input, events } = await eventFixture();
  const response = await postEvent({ ...input, ...changes }, token);
  expect(await events()).toHaveLength(0);
  expect(response.status).toBe(status);
  expect(response.type).toBe('application/json');
  if (status === 400) {
    expect(response.body.error).toEqual(expect.stringMatching(/\S/));
  } else {
    expect(response.body).toEqual({
      error: status === 401 ? 'Unauthorized' : 'Forbidden',
    });
  }
}

describe('POST /api/events', () => {
  let admin: Awaited<ReturnType<typeof loginAs>>;
  let userToken: string;

  beforeAll(async () => {
    admin = await loginAs('ADMIN');
    userToken = (await loginAs('USER')).token;
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    for (const id of userIds) {
      await prisma.user.delete({ where: { id } });
    }
  });

  it('rejects unauthenticated requests without creating an event', async () => {
    await expectRejected(401);
  });

  it('rejects an invalid JWT without creating an event', async () => {
    await expectRejected(401, 'not-a-jwt');
  });

  it('rejects an expired ADMIN token without creating an event', async () => {
    const exp = Math.floor(Date.now() / 1000) - 120;
    const expired = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(admin.id)
      .setIssuedAt(exp - 3600)
      .setExpirationTime(exp)
      .sign(Buffer.from(secret));
    await expectRejected(401, expired);
  });

  it('forbids a logged-in USER without creating an event', async () => {
    await expectRejected(403, userToken);
  });

  it.each([
    ['a priced event', 1499.95, 120],
    ['a free event', 0, 120],
    ['an event with zero available seats', 1499.95, 0],
  ] as const)(
    'allows an ADMIN to create %s',
    async (_, ticketPrice, availableSeats) => {
      const { input, events } = await eventFixture();
      const body = { ...input, ticketPrice, availableSeats };
      const response = await postEvent(body, admin.token);
      expect(response.status).toBe(201);
      expect(response.type).toBe('application/json');

      const rows = await events();
      expect(rows).toHaveLength(1);
      const [saved] = rows;
      expect(z.uuid().safeParse(saved.id).success).toBe(true);
      expect(saved).toMatchObject({
        eventCode: body.eventCode,
        name: body.name,
        venue: body.venue,
        category: body.category,
        dateTime: new Date(body.dateTime),
        availableSeats,
      });
      expect(saved.ticketPrice.equals(String(ticketPrice))).toBe(true);
      expect(response.body.event).toMatchObject({
        ...body,
        id: saved.id,
        dateTime: saved.dateTime.toISOString(),
        ticketPrice: saved.ticketPrice.toString(),
      });
    },
  );

  it.each([
    'eventCode',
    'name',
    'venue',
    'category',
    'dateTime',
    'ticketPrice',
    'availableSeats',
  ])('rejects missing %s', async (field) => {
    await expectRejected(400, admin.token, { [field]: undefined });
  });

  describe.each(['eventCode', 'name', 'venue', 'category'])('%s', (field) => {
    it('rejects an empty string', async () => {
      await expectRejected(400, admin.token, { [field]: '' });
    });

    it('rejects whitespace only', async () => {
      await expectRejected(400, admin.token, { [field]: '  \t  ' });
    });
  });

  it.each([
    ['an invalid date and time', { dateTime: 'not-a-timestamp' }],
    ['a negative ticket price', { ticketPrice: -0.01 }],
    ['more than two fractional digits', { ticketPrice: 12.345 }],
    ['a price exceeding Decimal(12,2)', { ticketPrice: 10_000_000_000 }],
    ['negative seats', { availableSeats: -1 }],
    ['fractional seats', { availableSeats: 1.5 }],
    [
      'seats exceeding the PostgreSQL integer range',
      { availableSeats: 2_147_483_648 },
    ],
  ] as const)('rejects %s', async (_, changes) => {
    await expectRejected(400, admin.token, changes);
  });

  it.each([
    ['eventCode', 123],
    ['name', false],
    ['venue', ['Pune']],
    ['category', { name: 'Music' }],
    ['dateTime', 123456789],
    ['ticketPrice', true],
    ['availableSeats', '120'],
  ] as const)('rejects an incorrect type for %s', async (field, value) => {
    await expectRejected(400, admin.token, { [field]: value });
  });

  it('returns 409 for the same event code and leaves the original unchanged', async () => {
    const { input, events } = await eventFixture();
    const original = await prisma.event.create({
      data: { ...input, dateTime: new Date(input.dateTime) },
    });
    const response = await postEvent(
      {
        ...input,
        name: `Replacement ${input.name}`,
        venue: 'Another venue',
        ticketPrice: 99.99,
        availableSeats: 42,
      },
      admin.token,
    );

    expect(await events()).toEqual([original]);
    expect(response.status).toBe(409);
    expect(response.type).toBe('application/json');
    expect(response.body.error).toMatch(/event\s*code/i);
    expect(response.body.error).toMatch(
      /already|exists|duplicate|taken|in use|conflict/i,
    );
  });
});
