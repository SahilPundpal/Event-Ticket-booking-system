import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.js';

// Node 22 exposes the original JSON number before conversion to a JS number
// can hide excess fractional digits. Leave strings and other types untouched.
export function parseEventNumber(
  key: string,
  value: unknown,
  context?: { source?: string },
) {
  if (!['ticketPrice', 'availableSeats', 'tickets', 'seats'].includes(key))
    return value;
  if (typeof value !== 'number' || !context?.source) return value;
  return new Prisma.Decimal(context.source);
}

const text = z.string().trim().min(1);
const maxTicketPrice = '9999999999.99';
const nonnegativeNumber = z
  .instanceof(Prisma.Decimal, { error: 'Expected a JSON number.' })
  .refine(
    (value) => value.isFinite() && value.gte(0),
    'Expected a nonnegative number.',
  );

export const eventIdSchema = z.uuid();
export const positiveQuantity = nonnegativeNumber
  .refine(
    (value) => value.isInteger() && value.gt(0) && value.lte(2_147_483_647),
  )
  .transform((value) => value.toNumber());

export const addSeatsSchema = z.strictObject({ seats: positiveQuantity });

export const updateEventSchema = z.strictObject({
  eventCode: text,
  name: text,
  venue: text,
  category: text,
  dateTime: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .pipe(z.date()),
  ticketPrice: nonnegativeNumber.refine(
    (price) => price.decimalPlaces() <= 2 && price.lte(maxTicketPrice),
    'Maximum 9999999999.99 with up to two decimal places.',
  ),
});

export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const createEventSchema = updateEventSchema.extend({
  availableSeats: nonnegativeNumber
    .refine(
      (seats) => seats.isInteger() && seats.lte(2_147_483_647),
      'Expected an integer no greater than 2147483647.',
    )
    .transform((seats) => seats.toNumber()),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;

const utcDate = z.iso.date().transform((date) => new Date(`${date}T00:00:00Z`));
const queryPrice = z
  .string()
  .regex(/^\d+(?:\.\d{1,2})?$/)
  .transform((value) => new Prisma.Decimal(value))
  .refine((price) => price.lte(maxTicketPrice));

export const eventSearchSchema = z
  .strictObject({
    name: text.optional(),
    venue: text.optional(),
    category: text.optional(),
    startDate: utcDate.optional(),
    endDate: utcDate.optional(),
    minPrice: queryPrice.optional(),
    maxPrice: queryPrice.optional(),
  })
  .refine(
    ({ startDate, endDate }) => !startDate || !endDate || startDate <= endDate,
    'startDate must not be later than endDate.',
  )
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined ||
      maxPrice === undefined ||
      minPrice.lte(maxPrice),
    'minPrice must not exceed maxPrice.',
  );

export type EventSearchFilters = z.infer<typeof eventSearchSchema>;
