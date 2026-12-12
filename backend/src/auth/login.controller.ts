import type { Request, Response } from 'express';
import { loginUser } from './login.service.js';
import { loginSchema } from './schemas.js';

export async function login(req: Request, res: Response) {
  const input = loginSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: 'Invalid login details.' });
    return;
  }

  const token = await loginUser(input.data);
  if (!token) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  res.status(200).json({ token });
}
