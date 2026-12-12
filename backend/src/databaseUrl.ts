function endpoint(value: string) {
  const url = URL.parse(value);
  // Reject routing overrides so the driver uses the hostname we checked.
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.?$/i.test(url.hostname) ||
    url.pathname.length < 2 ||
    ['host', 'hostaddr', 'options', 'connectionString'].some((key) =>
      url.searchParams.has(key),
    )
  ) {
    throw new Error('Cannot verify test isolation: invalid PostgreSQL URL.');
  }

  // Neon adds "-pooler" to the first hostname label for pooled connections.
  return url.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^([^.]+)-pooler(?=\.|$)/, '$1');
}

export function resolveDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const { DATABASE_URL, DIRECT_URL, TEST_DATABASE_URL } = env;
  if (env.NODE_ENV !== 'test' && env.VITEST !== 'true') {
    if (!DATABASE_URL) {
      throw new Error(
        'DATABASE_URL is required for the application database client.',
      );
    }
    return DATABASE_URL;
  }

  if (!TEST_DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL is required in tests.');
  }
  if (!DATABASE_URL || !DIRECT_URL) {
    throw new Error(
      'Both production URLs are required to verify test isolation.',
    );
  }

  const testEndpoint = endpoint(TEST_DATABASE_URL);
  if (
    [DATABASE_URL, DIRECT_URL].some((url) => endpoint(url) === testEndpoint)
  ) {
    throw new Error('TEST_DATABASE_URL points to a production endpoint.');
  }
  return TEST_DATABASE_URL;
}
