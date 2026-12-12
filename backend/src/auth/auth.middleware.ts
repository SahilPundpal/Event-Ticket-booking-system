import type { RequestHandler } from 'express';
import type { Role } from '../generated/prisma/client.js';

// RED phase: neither guard may grant access until it is implemented.
const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: 'Not implemented.' });
};

export const authenticate = notImplemented;
export const requireRole: (role: Role) => RequestHandler = () => notImplemented;
