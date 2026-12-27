import { z } from 'zod';

export const loginSchema = z.object({
  body: z
    .object({
      tenantSlug: z.string().min(1).max(100),
      email: z.string().email().max(255),
      // Length bounds only here — complexity is enforced at password-set time,
      // not at login (don't leak policy details via login-time validation errors).
      password: z.string().min(8).max(128),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const refreshSchema = z.object({
  // The token normally arrives via the httpOnly cookie; the body field is
  // an optional fallback for non-browser clients.
  body: z.object({ refreshToken: z.string().min(10).optional() }).strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const logoutSchema = refreshSchema;

// Strong password policy for account creation / password changes.
export const passwordPolicy = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128)
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a number')
  .regex(/[^a-zA-Z0-9]/, 'Password must include a special character');