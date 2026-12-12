import request from 'supertest';
import { expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/prisma.js';

it('returns 404 for an unregistered route through Supertest', async () => {
  await request(app).get('/unregistered-route').expect(404);
});

it('can read the three application table names from the test database', async () => {
  const tables = await prisma.$queryRaw<{ name: string }[]>`
    SELECT table_name::text AS name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name IN ('User', 'Event', 'Booking')
    ORDER BY table_name
  `;

  expect(tables.map(({ name }) => name)).toEqual(['Booking', 'Event', 'User']);
});
