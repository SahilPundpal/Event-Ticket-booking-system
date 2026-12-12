import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

// Resolve from backend/src or backend/dist, independent of the working directory.
const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  loadEnvFile(envFile);
}
