import { afterAll } from 'vitest';
import { prisma } from '../../src/prisma.js';

afterAll(async () => {
  await prisma.$disconnect();
});
