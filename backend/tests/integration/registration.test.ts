import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, onTestFinished } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/prisma.js';

const register = (body: object) =>
  request(app).post('/api/auth/register').send(body);

async function registration() {
  const id = randomUUID();
  const name = `Test Registrant ${id}`;
  const email = `registration-${id}@example.com`;
  const password = `Test!7${randomUUID()}`;

  // Either marker can identify a stray row when the other field is invalid or absent.
  const matchingUsers = () =>
    prisma.user.findMany({
      where: {
        OR: [{ name }, { email: { equals: email, mode: 'insensitive' } }],
      },
      select: { id: true },
    });

  expect(await matchingUsers()).toHaveLength(0);
  onTestFinished(async () => {
    for (const user of await matchingUsers()) {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  return { name, email, password };
}

async function storedHash(email: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    select: { passwordHash: true },
  });
  return user.passwordHash;
}

describe('POST /api/auth/register', () => {
  it('returns 201 for an eight-character password and persists the user with the USER role', async () => {
    const input = await registration();
    const response = await register({
      ...input,
      password: input.password.slice(0, 8),
    });
    expect(response.status).toBe(201);

    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { name: true, email: true, role: true },
    });
    expect(user).toEqual({
      name: input.name,
      email: input.email,
      role: 'USER',
    });
  });

  it('stores separately salted password hashes for two users with the same password', async () => {
    const first = await registration();
    const second = await registration();
    expect((await register(first)).status).toBe(201);
    expect(
      (await register({ ...second, password: first.password })).status,
    ).toBe(201);

    const firstHash = await storedHash(first.email);
    const secondHash = await storedHash(second.email);
    for (const hash of [firstHash, secondHash]) {
      expect(hash.includes(first.password)).toBe(false);
      expect(
        /^\$(?:2[aby]|argon2id|scrypt|pbkdf2-sha(?:256|512))\$/.test(hash),
      ).toBe(true);
    }
    expect(firstHash === secondHash).toBe(false);
  });

  it('omits password fields, plaintext and the stored hash from the response', async () => {
    const input = await registration();
    const response = await register(input);
    expect(response.status).toBe(201);

    const hash = await storedHash(input.email);
    expect(/"password(?:Hash)?"\s*:/i.test(response.text)).toBe(false);
    expect(response.text.includes(input.password)).toBe(false);
    expect(response.text.includes(hash)).toBe(false);
  });

  it.each(['identical', 'case-varied'])(
    'returns 409 and keeps one account for duplicate email (%s)',
    async (variant) => {
      const input = await registration();
      const email =
        variant === 'identical' ? input.email : input.email.toUpperCase();
      expect((await register({ ...input, email })).status).toBe(201);
      const duplicate = await register({
        ...input,
        name: `Other ${input.name}`,
      });
      expect(duplicate.status).toBe(409);
      expect(
        await prisma.user.count({
          where: { email: { equals: input.email, mode: 'insensitive' } },
        }),
      ).toBe(1);
    },
  );

  it('returns 400 for a malformed email', async () => {
    const input = await registration();
    const response = await register({
      ...input,
      email: `invalid-${randomUUID()}`,
    });
    expect(response.status).toBe(400);
  });

  it.each(['name', 'email', 'password'])(
    'returns 400 when %s is missing',
    async (field) => {
      const input = await registration();
      const response = await register({ ...input, [field]: undefined });
      expect(response.status).toBe(400);
    },
  );

  it.each(['', '  \t  '])('returns 400 for a blank name (%j)', async (name) => {
    const input = await registration();
    expect((await register({ ...input, name })).status).toBe(400);
  });

  it('returns 400 for a seven-character password', async () => {
    const input = await registration();
    const response = await register({
      ...input,
      password: input.password.slice(0, 7),
    });
    expect(response.status).toBe(400);
  });

  it('returns 400 for an explicit ADMIN role and creates no account', async () => {
    const input = await registration();
    const response = await register({ ...input, role: 'ADMIN' });
    expect(response.status).toBe(400);
    expect(
      await prisma.user.count({
        where: { email: { equals: input.email, mode: 'insensitive' } },
      }),
    ).toBe(0);
  });
});
