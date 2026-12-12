import { PrismaPg } from '@prisma/adapter-pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '../../src/generated/prisma/client.js';

// Exercise the application's URL selection without loading .env or a real driver.
vi.mock('../../src/env.js', () => ({}));
vi.mock('@prisma/adapter-pg', () => ({ PrismaPg: vi.fn(class {}) }));
vi.mock('../../src/generated/prisma/client.js', () => ({
  PrismaClient: vi.fn(class {}),
}));

const direct = 'postgresql://app:fake@ep-production.example.invalid/tickets';
const pooled =
  'postgresql://app:fake@ep-production-pooler.example.invalid/tickets';
const isolated =
  'postgresql://tester:fake@ep-testing-pooler.example.invalid/tickets';

describe('Prisma database isolation in test mode', () => {
  beforeEach(() => {
    // Client initialization runs once per module import.
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', pooled);
    vi.stubEnv('DIRECT_URL', direct);
    vi.stubEnv('TEST_DATABASE_URL', undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  async function expectRejectionBeforeClientSetup() {
    await expect(import('../../src/prisma.js')).rejects.toThrow();
    expect(PrismaPg).not.toHaveBeenCalled();
    expect(PrismaClient).not.toHaveBeenCalled();
  }

  it('rejects a missing TEST_DATABASE_URL even when both production URLs exist', async () => {
    await expectRejectionBeforeClientSetup();
  });

  it.each([
    ['a malformed URL', 'not-a-url'],
    ['a non-PostgreSQL URL', 'https://ep-testing.example.invalid/tickets'],
    ['the production direct endpoint', direct],
    ['the production pooled endpoint', pooled],
    [
      'different credentials on the production endpoint',
      'postgresql://tester:other@ep-production.example.invalid/tickets',
    ],
  ])('rejects %s', async (_, url) => {
    vi.stubEnv('TEST_DATABASE_URL', url);
    await expectRejectionBeforeClientSetup();
  });

  it('recognizes a pooled alias even when both production URLs are direct', async () => {
    vi.stubEnv('DATABASE_URL', direct);
    vi.stubEnv('TEST_DATABASE_URL', pooled);
    await expectRejectionBeforeClientSetup();
  });

  it('uses only the isolated TEST_DATABASE_URL for the adapter', async () => {
    vi.stubEnv('TEST_DATABASE_URL', isolated);
    await import('../../src/prisma.js');

    expect(PrismaPg).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ connectionString: isolated }),
    );
    expect(PrismaClient).toHaveBeenCalledOnce();
  });
});
