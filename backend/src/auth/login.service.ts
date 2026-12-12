import { argon2id, hash, verify } from 'argon2';
import { prisma } from '../prisma.js';
import { signAccessToken } from './jwt.js';
import type { LoginCredentials } from './schemas.js';

export async function loginUser({ email, password }: LoginCredentials) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true, passwordHash: true },
  });

  if (!user) {
    // Keep the cost of a failed login similar for unknown and registered emails.
    await hash(password, { type: argon2id });
    return null;
  }

  if (!(await verify(user.passwordHash, password))) return null;

  return signAccessToken(user.id, user.role);
}
