import { randomBytes, randomUUID } from 'node:crypto';
import { argon2id, hash } from 'argon2';
import request, { type Response } from 'supertest';
import { afterAll, expect, vi } from 'vitest';
import { z } from 'zod';
import type { Role } from '../../src/generated/prisma/client.js';
import { prisma } from '../../src/prisma.js';

vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
export const { app } = await import('../../src/app.js');
const password = randomBytes(24).toString('hex');
const passwordHash = await hash(password, { type: argon2id });
const userIds: string[] = [];
const eventIds: string[] = [];

export async function account(role: Role = 'USER') {
  const email = `fixture-${randomUUID()}@example.com`;
  const { id } = await prisma.user.create({
    data: { name: 'Ticket holder', email, role, passwordHash },
    select: { id: true },
  });
  userIds.push(id);
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password });
  expect(login.status).toBe(200);
  return { id, auth: `Bearer ${z.string().min(1).parse(login.body.token)}` };
}

export type Account = Awaited<ReturnType<typeof account>>;

export async function createEvent(
  availableSeats = 5,
  dateTime = new Date(Date.now() + 604800000),
) {
  const event = await prisma.event.create({
    data: {
      eventCode: randomUUID(),
      name: 'Acoustic Night',
      venue: 'Mumbai',
      category: 'Music',
      dateTime,
      availableSeats,
      ticketPrice: '199.95',
    },
  });
  eventIds.push(event.id);
  return event;
}

export function readEvent(id: string) {
  return prisma.event.findUniqueOrThrow({
    where: { id },
    include: { bookings: true },
  });
}

export async function race(calls: PromiseLike<Response>[]) {
  const results = await Promise.allSettled(calls);
  return results.map((result) => {
    if (result.status === 'rejected')
      throw new Error('A concurrent request failed in transit.');
    return result.value.status;
  });
}

afterAll(async () => {
  vi.unstubAllEnvs();
  const owned = await prisma.booking.findMany({
    where: { eventId: { in: eventIds }, userId: { in: userIds } },
    select: { id: true },
  });
  const removed = await prisma.$transaction([
    prisma.booking.deleteMany({
      where: { id: { in: owned.map((b) => b.id) } },
    }),
    prisma.event.deleteMany({ where: { id: { in: eventIds } } }),
    prisma.user.deleteMany({ where: { id: { in: userIds } } }),
  ]);
  expect(removed.map((r) => r.count)).toEqual([
    owned.length,
    eventIds.length,
    userIds.length,
  ]);
}, 60000);
