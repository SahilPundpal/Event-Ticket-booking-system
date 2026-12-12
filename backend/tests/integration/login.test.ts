import { randomBytes, randomUUID } from 'node:crypto';
import { errors, jwtVerify } from 'jose';
import request from 'supertest';
import { afterAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { prisma } from '../../src/prisma.js';

// Set the suite's secret before the app can read its configuration.
const testSecret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', testSecret);
afterAll(() => {
  vi.unstubAllEnvs();
});
const { app } = await import('../../src/app.js');

type Credentials = { email: string; password: string };

async function freshCredentials(password: string = randomUUID()) {
  const email = `login-${randomUUID()}@example.com`;
  const where = { email: { equals: email, mode: 'insensitive' as const } };
  expect(await prisma.user.count({ where })).toBe(0);

  onTestFinished(async () => {
    const created = await prisma.user.findMany({ where, select: { id: true } });
    for (const { id } of created) {
      await prisma.user.delete({ where: { id } });
    }
  });

  return { email, password };
}

async function registeredUser(password?: string) {
  const credentials = await freshCredentials(password);
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Login Test', ...credentials });
  expect(response.status).toBe(201);
  const id: string = response.body.user.id;
  expect(typeof id).toBe('string');
  return { id, credentials };
}

function expectNoSecrets(value: unknown, ...secrets: string[]) {
  const json = JSON.stringify(value);
  expect(/"password(?:Hash)?"\s*:/i.test(json)).toBe(false);
  for (const secret of [testSecret, ...secrets]) {
    expect(json.includes(secret)).toBe(false);
  }
}

async function login(input: Partial<Credentials>, status: number) {
  const response = await request(app).post('/api/auth/login').send(input);
  expect(response.status).toBe(status);
  expect(response.type).toBe('application/json');
  expectNoSecrets(response.body, ...(input.password ? [input.password] : []));
  if (status !== 200) {
    expect('token' in response.body).toBe(false);
  }
  return response.body;
}

async function successfulLogin(credentials: Credentials) {
  const body = await login(credentials, 200);
  const token: string = body.token;
  expect(typeof token).toBe('string');
  const { payload } = await jwtVerify(token, Buffer.from(testSecret), {
    algorithms: ['HS256'],
  });
  return { body, token, payload };
}

describe('POST /api/auth/login', () => {
  it('returns 200 and a JWT signed with the isolated test secret', async () => {
    const { credentials } = await registeredUser();
    const { token } = await successfulLogin(credentials);
    await expect(
      jwtVerify(token, randomBytes(32), { algorithms: ['HS256'] }),
    ).rejects.toBeInstanceOf(errors.JWSSignatureVerificationFailed);
  });

  it('identifies the registered user and role in the verified JWT', async () => {
    const { credentials, id } = await registeredUser();
    const { payload } = await successfulLogin(credentials);
    expect(payload.sub).toBe(id);
    expect(payload.role).toBe('USER');
  });

  it('sets a finite future expiration on the JWT', async () => {
    const { credentials } = await registeredUser();
    const { payload } = await successfulLogin(credentials);
    expect(Number.isFinite(payload.exp)).toBe(true);
    expect(payload.exp).toBeGreaterThan(Date.now() / 1000);
  });

  it('keeps the password and stored hash out of responses and JWT claims', async () => {
    const { credentials, id } = await registeredUser();
    const { passwordHash } = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { passwordHash: true },
    });
    const { body, payload } = await successfulLogin(credentials);
    const failure = await login(
      { ...credentials, password: randomUUID() },
      401,
    );
    for (const value of [body, payload, failure]) {
      expectNoSecrets(value, credentials.password, passwordHash);
    }
  });

  it('rejects an incorrect password with 401', async () => {
    const { credentials } = await registeredUser();
    await login({ ...credentials, password: randomUUID() }, 401);
  });

  it('rejects an unregistered email with 401', async () => {
    await login(await freshCredentials(), 401);
  });

  it('returns the same generic error for wrong passwords and unknown emails', async () => {
    const { credentials } = await registeredUser();
    const unknown = await freshCredentials();
    const wrongPassword = await login(
      { ...credentials, password: unknown.password },
      401,
    );
    const unknownEmail = await login(unknown, 401);
    expect(typeof wrongPassword.error).toBe('string');
    expect(wrongPassword.error.trim().length).toBeGreaterThan(0);
    expect(wrongPassword).toEqual(unknownEmail);
  });

  it.each(['email', 'password'])(
    'returns 400 for missing %s',
    async (field) => {
      const credentials = await freshCredentials();
      await login({ ...credentials, [field]: undefined }, 400);
    },
  );

  it('returns 400 for a malformed email', async () => {
    await login(
      { email: `invalid-${randomUUID()}`, password: randomUUID() },
      400,
    );
  });

  it('matches the same account regardless of email case', async () => {
    const { credentials, id } = await registeredUser();
    const { payload } = await successfulLogin({
      ...credentials,
      email: credentials.email.toUpperCase(),
    });
    expect(payload.sub).toBe(id);
  });

  it('requires the original leading and trailing password whitespace', async () => {
    const { credentials } = await registeredUser(`  ${randomUUID()}  `);
    await successfulLogin(credentials);
    await login({ ...credentials, password: credentials.password.trim() }, 401);
  });

  it('keeps exactly the original user after repeated logins', async () => {
    const { credentials, id } = await registeredUser();
    await successfulLogin(credentials);
    await successfulLogin(credentials);
    const users = await prisma.user.findMany({
      where: { email: { equals: credentials.email, mode: 'insensitive' } },
      select: { id: true },
    });
    expect(users).toEqual([{ id }]);
  });
});
