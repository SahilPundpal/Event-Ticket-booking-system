import '../env.js';
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { Role } from '../generated/prisma/enums.js';

const algorithm = 'HS256';
const lifetimeSeconds = 60 * 60;

const accessTokenClaims = z.object({
  sub: z.uuid(),
  role: z.enum([Role.USER, Role.ADMIN]),
  iat: z.int().positive(),
  exp: z.int().positive(),
});

export function getJwtKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim(), 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }
  return Buffer.from(secret, 'utf8');
}

export function signAccessToken(userId: string, role: Role) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role })
    .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
    .setSubject(userId)
    .setIssuedAt(now)
    .setExpirationTime(now + lifetimeSeconds)
    .sign(getJwtKey());
}

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, getJwtKey(), {
    algorithms: [algorithm],
    requiredClaims: ['sub', 'role', 'iat', 'exp'],
    maxTokenAge: lifetimeSeconds,
  });
  const { sub, role } = accessTokenClaims.parse(payload);
  return { id: sub, role };
}
