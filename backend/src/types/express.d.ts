import type { User } from '../generated/prisma/client.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: Pick<User, 'id' | 'role'>;
  }
}
