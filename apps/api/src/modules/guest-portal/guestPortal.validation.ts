import { z } from 'zod';

export const getMyStaySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({ token: z.string().min(10) }).strict(),
});

export const requestQrSchema = z.object({
  body: z
    .object({
      token: z.string().min(10),
      purpose: z.enum(['CHECK_IN', 'SECURITY_EXIT']),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});
