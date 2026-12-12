import { randomBytes, randomUUID } from 'node:crypto';
import express, {
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { SignJWT, type JWTPayload } from 'jose';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Role } from '../../src/generated/prisma/client.js';

vi.mock('../../src/env.js', () => ({}));
const secret = randomBytes(32).toString('hex');
vi.stubEnv('JWT_SECRET', secret);
afterAll(() => {
  vi.unstubAllEnvs();
});

const { signAccessToken } = await import('../../src/auth/jwt.js');
const { authenticate, requireRole } =
  await import('../../src/auth/auth.middleware.js');

type Identity = { id: string; role: Role };
type TestRequest = Request & { user?: Identity };

function testRoutes(auth: RequestHandler = authenticate) {
  const app = express();
  const reached = vi.fn();
  function handler(req: TestRequest, res: Response) {
    reached();
    res.json({ user: req.user });
  }
  app.get('/profile', auth, handler);
  app.get('/admin', auth, requireRole('ADMIN'), handler);

  async function get(path: string, authorization?: string) {
    const call = request(app).get(path);
    if (authorization !== undefined) call.set('Authorization', authorization);
    return call;
  }

  return {
    async denied(path: string, status: 401 | 403, authorization?: string) {
      const response = await get(path, authorization);
      expect(reached).not.toHaveBeenCalled();
      expect(response.type).toBe('application/json');
      expect(response.status).toBe(status);
      expect(response.body).toEqual({
        error: status === 401 ? 'Unauthorized' : 'Forbidden',
      });
    },
    async allowed(path: string, user: Identity, authorization?: string) {
      const response = await get(path, authorization);
      expect(response.status).toBe(200);
      expect(reached).toHaveBeenCalledOnce();
      expect(response.body).toEqual({ user });
    },
  };
}

function claims(): JWTPayload {
  const iat = Math.floor(Date.now() / 1000);
  return { sub: randomUUID(), role: 'USER', iat, exp: iat + 3600 };
}

// Sign invalid fixtures independently of the application's valid-token issuer.
function signFixture(
  payload: JWTPayload,
  algorithm = 'HS256',
  key = Buffer.from(secret),
) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
    .sign(key);
}

describe('JWT authentication', () => {
  it('rejects a missing Authorization header', async () => {
    await testRoutes().denied('/profile', 401);
  });

  it('rejects an empty Bearer token', async () => {
    await testRoutes().denied('/profile', 401, 'Bearer ');
  });

  it('rejects a valid token under the wrong scheme', async () => {
    const token = await signAccessToken(randomUUID(), 'USER');
    await testRoutes().denied('/profile', 401, `Basic ${token}`);
  });

  it('rejects a malformed JWT', async () => {
    await testRoutes().denied('/profile', 401, 'Bearer not-a-jwt');
  });

  it('rejects an expired JWT', async () => {
    const exp = Math.floor(Date.now() / 1000) - 120;
    const token = await signFixture({ ...claims(), iat: exp - 3600, exp });
    await testRoutes().denied('/profile', 401, `Bearer ${token}`);
  });

  it('rejects an HS256 signature made with a different secret', async () => {
    const token = await signFixture(claims(), 'HS256', randomBytes(64));
    await testRoutes().denied('/profile', 401, `Bearer ${token}`);
  });

  it('rejects HS512 even with the correct secret', async () => {
    const token = await signFixture(claims(), 'HS512');
    await testRoutes().denied('/profile', 401, `Bearer ${token}`);
  });

  it.each(['sub', 'role', 'iat', 'exp'])(
    'rejects a signed JWT missing %s',
    async (claim) => {
      const payload = claims();
      delete payload[claim];
      const token = await signFixture(payload);
      await testRoutes().denied('/profile', 401, `Bearer ${token}`);
    },
  );

  it('rejects a signed JWT with an invalid role', async () => {
    const token = await signFixture({ ...claims(), role: 'SUPERUSER' });
    await testRoutes().denied('/profile', 401, `Bearer ${token}`);
  });

  it.each(['USER', 'ADMIN'] as const)(
    'passes the verified %s ID and role to the handler',
    async (role) => {
      const user = { id: randomUUID(), role };
      const token = await signAccessToken(user.id, user.role);
      await testRoutes().allowed('/profile', user, `Bearer ${token}`);
    },
  );
});

describe('ADMIN route with both guards', () => {
  it('forbids an authenticated USER', async () => {
    const token = await signAccessToken(randomUUID(), 'USER');
    await testRoutes().denied('/admin', 403, `Bearer ${token}`);
  });

  it('allows an authenticated ADMIN', async () => {
    const user = { id: randomUUID(), role: 'ADMIN' as const };
    const token = await signAccessToken(user.id, user.role);
    await testRoutes().allowed('/admin', user, `Bearer ${token}`);
  });

  it('rejects an unauthenticated request', async () => {
    await testRoutes().denied('/admin', 401);
  });
});

describe('requireRole in isolation', () => {
  // Supply an upstream identity without relying on authenticate to call next().
  function withIdentity(user?: Identity) {
    return testRoutes((req: TestRequest, _res, next) => {
      if (user) req.user = user;
      next();
    });
  }

  it('forbids USER', async () => {
    await withIdentity({ id: randomUUID(), role: 'USER' }).denied(
      '/admin',
      403,
    );
  });

  it('allows ADMIN', async () => {
    const user = { id: randomUUID(), role: 'ADMIN' as const };
    await withIdentity(user).allowed('/admin', user);
  });

  it('rejects a missing identity', async () => {
    await withIdentity().denied('/admin', 401);
  });
});
