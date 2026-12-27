import { z } from 'zod';

export const getGuestProfileSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({ guestId: z.string().uuid() }),
});

export const addNoteSchema = z.object({
  body: z
    .object({
      category: z.enum(['GENERAL', 'PREFERENCE', 'INCIDENT', 'COMPLIMENT']).default('GENERAL'),
      body: z.string().min(1).max(2000),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({ guestId: z.string().uuid() }),
});

export const addTagSchema = z.object({
  body: z
    .object({
      tagName: z.string().min(1).max(50),
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({ guestId: z.string().uuid() }),
});

export const removeTagSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({ guestId: z.string().uuid(), tagId: z.string().uuid() }),
});

export const upsertPreferenceSchema = z.object({
  body: z
    .object({
      key: z.string().min(1).max(60),
      value: z.string().min(1).max(500),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({ guestId: z.string().uuid() }),
});

export const listSegmentSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      tagName: z.string().min(1).max(50).optional(),
      minStays: z.coerce.number().int().min(0).optional(),
    })
    .strict(),
});