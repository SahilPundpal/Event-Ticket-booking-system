import '../env.js';
import { SignJWT } from 'jose';
import type { Role } from '../generated/prisma/client.js';

const lifetimeSeconds = 60 * 60;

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
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuedAt(now)
    .setExpirationTime(now + lifetimeSeconds)
    .sign(getJwtKey());
}
