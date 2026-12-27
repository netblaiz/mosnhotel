import { z } from 'zod';

const moduleKeys = [
  'POS',
  'CHANNEL_MANAGER',
  'CRM',
  'CONCIERGE',
  'REVENUE_MANAGEMENT',
  'REVIEW_MANAGEMENT',
  'ACCESS_CONTROL_HARDWARE',
  'ANALYTICS',
  'GROUP_BOOKING',
  'GUEST_NOTIFICATIONS_EMAIL',
  'GUEST_NOTIFICATIONS_SMS',
  'PAYMENTS',
  'EXPENSES',
  'MAINTENANCE',
] as const;

export const listModulesSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const setModuleEnabledSchema = z.object({
  body: z.object({ enabled: z.boolean() }).strict(),
  query: z.object({}).optional(),
  params: z.object({ moduleKey: z.enum(moduleKeys) }),
});