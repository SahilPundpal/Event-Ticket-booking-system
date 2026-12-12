import type { RequestHandler, Response } from 'express';
import type { Role } from '../generated/prisma/enums.js';
import { verifyAccessToken } from './jwt.js';

function unauthorized(res: Response) {
  res.status(401).json({ error: 'Unauthorized' });
}

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.get('Authorization') ?? '')?.[1];
  if (!token) return unauthorized(res);

  try {
    req.user = await verifyAccessToken(token);
  } catch {
    return unauthorized(res);
  }

  next();
};

export function requireRole(role: Role): RequestHandler {
  return (req, res, next) => {
    if (!req.user) return unauthorized(res);
    if (req.user.role !== role) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    next();
  };
}
