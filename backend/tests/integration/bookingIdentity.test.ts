import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import request from 'supertest';
import { app, createEvent, readEvent } from './fixtures.js';
import { signAccessToken } from '../../src/auth/jwt.js';

it('rejects a missing account before revealing whether a requested event is sold out or missing', async () => {
  const token = await signAccessToken(randomUUID(), 'USER');
  const event = await createEvent(0);
  const statuses = [];
  for (const id of [event.id, randomUUID()]) {
    const response = await request(app)
      .post(`/api/events/${id}/book`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tickets: 1 });
    statuses.push({ status: response.status, body: response.body });
  }
  expect(await readEvent(event.id)).toEqual({ ...event, bookings: [] });
  const unauthorized = { status: 401, body: { error: 'Unauthorized' } };
  expect(statuses).toEqual([unauthorized, unauthorized]);
});
