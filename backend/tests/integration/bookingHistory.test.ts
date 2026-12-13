import request from 'supertest';
import { beforeAll, describe, it, expect } from 'vitest';
import { prisma } from '../../src/prisma.js';
import { account, app, createEvent, type Account } from './fixtures.js';

describe('GET /api/bookings/me', () => {
  let user: Account, admin: Account;
  beforeAll(async () => {
    user = await account();
    admin = await account('ADMIN');
  }, 60000);
  function history(buyer?: Account) {
    const get = request(app).get('/api/bookings/me');
    return buyer ? get.set('Authorization', buyer.auth) : get;
  }
  it('requires authentication', async () => {
    const response = await history();
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Unauthorized' });
  });
  it('returns an empty collection for a new account', async () => {
    const response = await history(await account());
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ bookings: [] });
  });
  it.each(['USER', 'ADMIN'])(
    'returns only the %s owner’s history with exact totals and current event details',
    async (role) => {
      const buyer = await account(role === 'ADMIN' ? 'ADMIN' : 'USER');
      const event = await createEvent(8, new Date(Date.now() - 86400000));
      const { id, name, eventCode, venue, category, dateTime, availableSeats } =
        event;
      const eventInfo = {
        id,
        name,
        eventCode,
        venue,
        category,
        dateTime: dateTime.toISOString(),
        ticketPrice: '199.95',
        availableSeats,
      };
      const data = {
        eventId: id,
        userId: buyer.id,
        tickets: 2,
        totalPrice: '99.90',
      };
      const bookedAt = new Date(Date.now() - 604800000);
      const cancelledAt = new Date(bookedAt.getTime() + 60000);
      const first = await prisma.booking.create({
        data: { ...data, status: 'CANCELLED', bookedAt, cancelledAt },
      });
      const second = await prisma.booking.create({
        data: {
          ...data,
          tickets: 2147483647,
          totalPrice: '21474836469978525163.53',
        },
      });
      await prisma.booking.create({
        data: { ...data, userId: role === 'ADMIN' ? user.id : admin.id },
      });
      const response = await history(buyer);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        bookings: [
          {
            ...second,
            totalPrice: '21474836469978525163.53',
            bookedAt: second.bookedAt.toISOString(),
            event: eventInfo,
          },
          {
            ...first,
            totalPrice: '99.90',
            bookedAt: bookedAt.toISOString(),
            cancelledAt: cancelledAt.toISOString(),
            event: eventInfo,
          },
        ],
      });
    },
  );
  it('breaks timestamp ties by ascending booking ID', async () => {
    const buyer = await account();
    const event = await createEvent();
    const data = {
      userId: buyer.id,
      eventId: event.id,
      bookedAt: new Date(),
      tickets: 1,
      totalPrice: '199.95',
    };
    const records = await prisma.booking.createManyAndReturn({
      data: [data, data, data],
    });
    const response = await history(buyer);
    expect(response.status).toBe(200);
    expect(response.body.bookings.map((row: { id: string }) => row.id)).toEqual(
      records.map((row) => row.id).sort(),
    );
  });
});
