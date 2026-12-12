import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email());
const password = z.string().regex(/\S/);

export const loginSchema = z.strictObject({ email, password });
export type LoginCredentials = z.infer<typeof loginSchema>;

export const registrationSchema = z.strictObject({
  name: z.string().trim().min(1),
  email,
  password: password.min(8),
});
