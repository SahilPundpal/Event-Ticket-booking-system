import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { demoConfig } from '../../src/demoConfig.js';

const local = 'postgresql://127.0.0.1:55432/eventora_demo';
const env = {
  NODE_ENV: 'development',
  DEMO_DATABASE_URL: local,
  DEMO_ADMIN_EMAIL: 'Review@Example.com',
  DEMO_ADMIN_PASSWORD: randomBytes(24).toString('hex'),
};
describe('local demo configuration', () => {
  it('requires intentional development mode and a dedicated local database', () => {
    expect(demoConfig(env).email).toBe('review@example.com');
    expect(demoConfig(env).url === local).toBe(true);
  });
  it.each([
    { NODE_ENV: 'production' },
    { NODE_ENV: 'test' },
    { VITEST: 'true' },
    { DEMO_DATABASE_URL: undefined },
    { DEMO_DATABASE_URL: 'postgresql://remote.invalid/eventora_demo' },
    { DEMO_DATABASE_URL: 'postgresql://127.0.0.1/app' },
    { DEMO_DATABASE_URL: local + '?host=remote.invalid' },
    { TEST_DATABASE_URL: local },
    { DIRECT_URL: local },
    { DATABASE_URL: local },
    { DEMO_ADMIN_EMAIL: 'invalid' },
    { DEMO_ADMIN_PASSWORD: '' },
  ])('refuses unsafe settings %#', (overrides) => {
    expect(() => demoConfig({ ...env, ...overrides })).toThrow();
  });
});
