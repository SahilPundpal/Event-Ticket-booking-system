import { z } from 'zod';

export function demoConfig(env: NodeJS.ProcessEnv) {
  const url = env.DEMO_DATABASE_URL;
  const target = url && URL.parse(url);
  const email = z.email().safeParse(env.DEMO_ADMIN_EMAIL?.trim().toLowerCase());
  const password = env.DEMO_ADMIN_PASSWORD;
  // Reserve one database name exclusively for the local demo. Block driver overrides.
  const collision = [
    env.DATABASE_URL,
    env.DIRECT_URL,
    env.TEST_DATABASE_URL,
  ].some((raw) => {
    if (!raw) return false;
    const existing = URL.parse(raw);
    return (
      !existing || decodeURIComponent(existing.pathname) === '/eventora_demo'
    );
  });
  if (
    env.NODE_ENV !== 'development' ||
    env.VITEST ||
    env.PGOPTIONS ||
    collision ||
    !url ||
    !target ||
    !['postgresql:', 'postgres:'].includes(target.protocol) ||
    target.hostname !== '127.0.0.1' ||
    !target.port ||
    target.pathname !== '/eventora_demo' ||
    target.search ||
    target.hash ||
    !email.success ||
    !password ||
    password.trim().length < 12
  ) {
    throw new Error('Invalid demo configuration.');
  }
  return { url, email: email.data, password };
}
