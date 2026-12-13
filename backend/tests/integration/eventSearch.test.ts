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

const listing = z.strictObject({
  events: z.array(
    z.strictObject({
      id: z.uuid(),
      eventCode: z.string(),
      name: z.string(),
      venue: z.string(),
      category: z.string(),
      dateTime: z.iso.datetime(),
      ticketPrice: z.string(),
      availableSeats: z.int(),
    }),
  ),
});

type Query = Record<string, string | string[]>;
const userIds: string[] = [];
let persisted: Event[] = [];
const eventIds = () => persisted.map(({ id }) => id);
const prefix = `SEARCH-${randomUUID()}`;
const code = (label: string) => `${prefix}-${label}`;

async function loginAs(role: Role) {
  const email = `event-search-${randomUUID()}@example.com`;
  const password = randomBytes(32).toString('hex');
  const { id } = await prisma.user.create({
    data: {
      name: 'Event Search Test',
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

const now = Date.now();
const day = (offset: number) =>
  new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
const startDate = day(14);
const endDate = day(15);
const dates = { startDate, endDate };
const prices = { minPrice: '10.00', maxPrice: '10.01' };
const allFilters = {
  name: 'Moon',
  venue: 'East Hall',
  category: 'Concert',
  ...dates,
  ...prices,
};

function event(label: string, date: string, time: string, ticketPrice: string) {
  return {
    eventCode: code(label),
    name: 'Blue Moon',
    venue: 'East Hall',
    category: 'Concert',
    dateTime: new Date(`${date}T${time}Z`),
    ticketPrice,
    availableSeats: 100,
  };
}

function search(query: Query, token?: string) {
  const call = request(app).get('/api/events/search').query(query);
  if (token !== undefined) call.set('Authorization', `Bearer ${token}`);
  return call;
}

describe('GET /api/events/search', () => {
  let user: Awaited<ReturnType<typeof loginAs>>;
  let admin: Awaited<ReturnType<typeof loginAs>>;

  beforeAll(async () => {
    user = await loginAs('USER');
    admin = await loginAs('ADMIN');

    // Only SOLD matches all five criteria. START, AFTER, TIE-A, TIE-B
    // and FILM each miss just one. Insert the timestamp ties in reverse.
    persisted = await prisma.event.createManyAndReturn({
      data: [
        event('AFTER', day(16), '00:00:00', '10.01'),
        event('PAST', day(-7), '12:00:00', '10.00'),
        event('FREE', day(13), '23:59:59.999', '0'),
        event('START', startDate, '00:00:00', '9.99'),
        { ...event('SOLD', startDate, '12:00:00', '10.00'), availableSeats: 0 },
        {
          ...event('TIE-B', endDate, '00:00:00', '10.00'),
          name: 'Blue Moon Live',
          venue: 'West Hall',
        },
        { ...event('TIE-A', endDate, '00:00:00', '10.00'), name: 'Gold 50%' },
        {
          ...event('FILM', endDate, '12:00:00', '10.01'),
          category: 'Concert Film',
        },
        {
          ...event('END', endDate, '23:59:59.999', '10.01'),
          name: 'Gold 50X',
          venue: 'East Park',
          category: 'Dance',
        },
        {
          ...event('MAX', day(16), '12:00:00', '9999999999.99'),
          name: 'Gold_Stage',
          venue: 'Hilltop',
          category: 'Dance',
        },
      ],
    });
    expect(persisted).toHaveLength(10);
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    const [events, users] = await prisma.$transaction([
      prisma.event.deleteMany({ where: { id: { in: eventIds() } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
    expect(events.count).toBe(persisted.length);
    expect(users.count).toBe(userIds.length);
  });

  async function expectUnauthorized(token?: string) {
    const response = await search({}, token);
    expect(response.status).toBe(401);
    expect(response.type).toBe('application/json');
    expect(response.body).toEqual({ error: 'Unauthorized' });
  }

  it('rejects missing authentication', async () => {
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

  async function results(query: Query, token = user.token) {
    const response = await search(query, token);
    expect(response.status).toBe(200);
    expect(response.type).toBe('application/json');
    return listing.parse(response.body).events;
  }

  async function expectMatches(
    query: Query,
    labels: string[],
    token = user.token,
  ) {
    const events = await results(query, token);
    // Preserve order and duplicates while ignoring other suites' rows.
    const ids = new Set(eventIds());
    const owned = events.filter(({ id }) => ids.has(id));
    const expected = labels.map((label) => {
      const row = persisted.find(({ eventCode }) => eventCode === code(label));
      if (!row) throw new Error(`Unknown search fixture: ${label}`);
      return {
        id: row.id,
        eventCode: row.eventCode,
        name: row.name,
        venue: row.venue,
        category: row.category,
        dateTime: row.dateTime.toISOString(),
        ticketPrice: row.ticketPrice.toString(),
        availableSeats: row.availableSeats,
      };
    });
    expect(owned).toEqual(expected);
  }

  it.each(['USER', 'ADMIN'] as const)(
    'allows an authenticated %s to search',
    async (role) => {
      await expectMatches(
        { name: 'Stage' },
        ['MAX'],
        role === 'USER' ? user.token : admin.token,
      );
    },
  );

  const inRange = ['START', 'SOLD', 'TIE-A', 'TIE-B', 'FILM', 'END'];
  const upcoming = ['FREE', ...inRange, 'AFTER', 'MAX'];
  const concerts = ['FREE', 'START', 'SOLD', 'TIE-A', 'TIE-B', 'AFTER'];
  const eastHall = ['FREE', 'START', 'SOLD', 'TIE-A', 'FILM', 'AFTER'];
  const moon = ['FREE', 'START', 'SOLD', 'TIE-B', 'FILM', 'AFTER'];
  const matches: [string, Query, string[]][] = [
    [
      'lists each upcoming event once in date and code order without filters',
      {},
      upcoming,
    ],
    ['matches the exact name', { name: 'Blue Moon Live' }, ['TIE-B']],
    ['matches part of a name', { name: 'ue Mo' }, moon],
    ['ignores name case', { name: 'mOoN' }, moon],
    ['trims the name', { name: '  Moon  ' }, moon],
    ['treats % literally in names', { name: '50%' }, ['TIE-A']],
    ['treats _ literally in names', { name: 'Gold_' }, ['MAX']],
    ['matches the exact venue', { venue: 'East Hall' }, eastHall],
    [
      'matches part of a venue',
      { venue: 'Hall' },
      ['FREE', 'START', 'SOLD', 'TIE-A', 'TIE-B', 'FILM', 'AFTER'],
    ],
    ['ignores venue case', { venue: 'eAST hALL' }, eastHall],
    [
      'trims the exact category and excludes longer values',
      { category: ' Concert ' },
      concerts,
    ],
    ['ignores category case', { category: 'cOnCeRt' }, concerts],
    ['excludes partial categories', { category: 'Conc' }, []],
    [
      'includes start midnight with only startDate',
      { startDate },
      [...inRange, 'AFTER', 'MAX'],
    ],
    [
      'includes all of endDate but excludes the next midnight',
      { endDate },
      ['FREE', ...inRange],
    ],
    ['includes both UTC days and orders ties by eventCode', dates, inRange],
    [
      'includes one full UTC day for equal dates',
      { startDate: endDate, endDate },
      ['TIE-A', 'TIE-B', 'FILM', 'END'],
    ],
    [
      'excludes past events even inside the range',
      { startDate: day(-8), endDate },
      ['FREE', ...inRange],
    ],
    [
      'includes the exact minimum and excludes one cent less',
      { minPrice: '10' },
      ['SOLD', 'TIE-A', 'TIE-B', 'FILM', 'END', 'AFTER', 'MAX'],
    ],
    [
      'includes the exact maximum and excludes one cent more',
      { maxPrice: '10' },
      ['FREE', 'START', 'SOLD', 'TIE-A', 'TIE-B'],
    ],
    [
      'includes both decimal price boundaries',
      prices,
      ['SOLD', 'TIE-A', 'TIE-B', 'FILM', 'END', 'AFTER'],
    ],
    [
      'compares prices numerically across 9.99 and 10.1',
      { minPrice: '9.99', maxPrice: '10.1' },
      [...inRange, 'AFTER'],
    ],
    [
      'matches an exact decimal price',
      { minPrice: '10.01', maxPrice: '10.01' },
      ['FILM', 'END', 'AFTER'],
    ],
    [
      'accepts the highest Decimal(12,2) price',
      { minPrice: '9999999999.99' },
      ['MAX'],
    ],
    ['accepts zero as the minimum', { minPrice: '0' }, upcoming],
    [
      'returns only free events for a zero maximum',
      { maxPrice: '0' },
      ['FREE'],
    ],
    [
      'combines name and venue',
      { name: 'Moon', venue: 'East Hall' },
      ['FREE', 'START', 'SOLD', 'FILM', 'AFTER'],
    ],
    [
      'combines venue and category',
      { venue: 'East Hall', category: 'Concert' },
      ['FREE', 'START', 'SOLD', 'TIE-A', 'AFTER'],
    ],
    [
      'combines category and price',
      { category: 'Concert', ...prices },
      ['SOLD', 'TIE-A', 'TIE-B', 'AFTER'],
    ],
    [
      'combines date and price',
      { ...dates, ...prices },
      ['SOLD', 'TIE-A', 'TIE-B', 'FILM', 'END'],
    ],
    [
      'applies all five criteria together and includes the sold-out match',
      allFilters,
      ['SOLD'],
    ],
    [
      'excludes events matching only one of two incompatible filters',
      { name: 'Moon', venue: 'East Park' },
      [],
    ],
  ];
  it.each(matches)('%s', async (_, query, labels) => {
    await expectMatches(query, labels);
  });

  it('returns an empty array for a unique unmatched name', async () => {
    expect(await results({ name: `absent-${randomUUID()}` })).toEqual([]);
  });

  it('leaves the persisted events unchanged', async () => {
    const response = await search(dates, user.token);
    const rows = await prisma.event.findMany({
      where: { id: { in: eventIds() } },
    });
    expect(rows).toHaveLength(persisted.length);
    expect(rows).toEqual(expect.arrayContaining(persisted));
    expect(response.status).toBe(200);
  });

  async function expectInvalid(query: Query) {
    const response = await search(query, user.token);
    expect(response.status).toBe(400);
    expect(response.type).toBe('application/json');
    const { error } = z
      .strictObject({ error: z.string().trim().min(1) })
      .parse(response.body);
    expect(
      /prisma|postgres(?:ql)?:\/\/|\n\s*at\s|eyJ[\w-]+\./i.test(error),
    ).toBe(false);
    expect(error.includes(secret) || error.includes(user.token)).toBe(false);
  }

  const invalid: [string, Query][] = [
    ['invalid startDate', { startDate: 'not-a-date' }],
    ['invalid endDate', { endDate: '31/12/2030' }],
    ['a timestamp instead of a date', { endDate: `${endDate}T00:00:00Z` }],
    ['an impossible start date', { startDate: '2030-02-30' }],
    ['an impossible end date', { endDate: '2030-04-31' }],
    ['a reversed date range', { startDate: endDate, endDate: startDate }],
    ['negative minPrice', { minPrice: '-0.01' }],
    ['negative maxPrice', { maxPrice: '-1' }],
    ['a reversed price range', { minPrice: '10.01', maxPrice: '10' }],
    ['nonnumeric minPrice', { minPrice: 'free' }],
    ['trailing text in maxPrice', { maxPrice: '10usd' }],
    ['exponential notation', { minPrice: '1e2' }],
    ['hexadecimal notation', { maxPrice: '0x10' }],
    ['whitespace-only prices', { minPrice: '  ' }],
    ['minPrice overflow', { minPrice: '10000000000' }],
    ['maxPrice overflow', { maxPrice: '10000000000.00' }],
    ['fractional cents', { minPrice: '10.001' }],
    ['extra fractional zeros', { maxPrice: '10.000' }],
  ];
  it.each(invalid)('rejects %s', async (_, query) => {
    await expectInvalid(query);
  });

  it.each(['name', 'venue', 'category'])(
    'rejects whitespace-only %s',
    async (field) => {
      await expectInvalid({ [field]: '  \t ' });
    },
  );

  it.each(Object.keys(allFilters))('rejects empty %s', async (field) => {
    await expectInvalid({ [field]: '' });
  });

  it.each(Object.entries(allFilters))(
    'rejects repeated %s',
    async (field, value) => {
      await expectInvalid({ [field]: [value, value] });
    },
  );
});
