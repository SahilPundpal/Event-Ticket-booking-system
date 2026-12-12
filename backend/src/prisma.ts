import './env.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { resolveDatabaseUrl } from './databaseUrl.js';
import { PrismaClient } from './generated/prisma/client.js';

const connectionString = resolveDatabaseUrl(process.env);
const adapter = new PrismaPg({ connectionString });
export const prisma = new PrismaClient({ adapter });
