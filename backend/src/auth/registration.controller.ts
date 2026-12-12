import type { Request, Response } from 'express';
import { registerUser } from './registration.service.js';
import { registrationSchema } from './schemas.js';

export async function register(req: Request, res: Response) {
  const input = registrationSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: 'Invalid registration details.' });
    return;
  }

  const user = await registerUser(input.data);
  if (!user) {
    res.status(409).json({ error: 'Email is already registered.' });
    return;
  }

  res.status(201).json({ user });
}
