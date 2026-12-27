import { z } from 'zod';

export const createGuestSchema = z.object({
  body: z
    .object({
      firstName: z.string().min(1).max(100),
      lastName: z.string().min(1).max(100),
      email: z.string().email().max(255).optional(),
      phone: z.string().max(30).optional(),
      nationality: z.string().length(2).optional(), // ISO 3166-1 alpha-2
      dateOfBirth: z.string().date().optional(), // plaintext in transit over TLS; encrypted at rest
      idDocumentType: z.enum(['passport', 'national_id', 'drivers_license']).optional(),
      idDocumentNumber: z.string().max(50).optional(),
      consentGiven: z.boolean(),
      marketingOptIn: z.boolean().default(false),
    })
    .strict()
    .refine((data) => data.consentGiven === true, {
      message: 'Guest data processing consent is required',
      path: ['consentGiven'],
    }),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const getGuestSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({ guestId: z.string().uuid() }),
});

export const listGuestsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({ search: z.string().max(200).optional() }).strict(),
});