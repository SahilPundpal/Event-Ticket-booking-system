import { argon2id, hash } from 'argon2';
import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../prisma.js';

type Registration = {
  name: string;
  email: string;
  password: string;
};

export async function registerUser({ name, email, password }: Registration) {
  const passwordHash = await hash(password, { type: argon2id });

  try {
    return await prisma.user.create({
      data: { name, email, passwordHash },
      select: { id: true, name: true, email: true, role: true },
    });
  } catch (error) {
    // Let the unique email index arbitrate concurrent registrations.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return null;
    }
    throw error;
  }
}
