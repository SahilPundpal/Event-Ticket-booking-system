import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.js';

// Node 22 exposes the original JSON number before conversion to a JS number
// can hide excess fractional digits. Leave strings and other types untouched.
export function parseEventNumber(
  key: string,
  value: unknown,
  context?: { source?: string },
) {
  if (key !== 'ticketPrice' && key !== 'availableSeats') return value;
  if (typeof value !== 'number' || !context?.source) return value;
  return new Prisma.Decimal(context.source);
}

const text = z.string().trim().min(1);
const nonnegativeNumber = z
  .instanceof(Prisma.Decimal, { error: 'Expected a JSON number.' })
  .refine(
    (value) => value.isFinite() && value.gte(0),
    'Expected a nonnegative number.',
  );

export const createEventSchema = z.strictObject({
  eventCode: text,
  name: text,
  venue: text,
  category: text,
  dateTime: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .pipe(z.date()),
  ticketPrice: nonnegativeNumber.refine(
    (price) => price.decimalPlaces() <= 2 && price.lte('9999999999.99'),
    'Maximum 9999999999.99 with up to two decimal places.',
  ),
  availableSeats: nonnegativeNumber
    .refine(
      (seats) => seats.isInteger() && seats.lte(2_147_483_647),
      'Expected an integer no greater than 2147483647.',
    )
    .transform((seats) => seats.toNumber()),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
