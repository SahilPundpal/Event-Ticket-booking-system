import type { Request, Response } from 'express';
import { z } from 'zod';
import { registerUser } from './registration.service.js';

const registrationSchema = z.strictObject({
  name: z.string().trim().min(1),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).regex(/\S/),
});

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
