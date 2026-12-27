import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

// OWASP A05 (Security Misconfiguration): validate all config at boot and
// refuse to start with weak/missing secrets rather than falling back to
// insecure defaults.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  MONGODB_URL: z.string().optional(), // used only by optional flexible-schema modules
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

  QR_SIGNING_SECRET: z.string().min(32, 'QR_SIGNING_SECRET must be at least 32 characters'),
  QR_CHECKIN_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15 min validity window
  QR_CHECKOUT_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  QR_ROOM_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(86400), // 24h, re-issued daily

  // Guest portal magic links — how a guest reaches their check-in/checkout QR
  // without a staff-style login. See modules/guest-portal.
  GUEST_PORTAL_SECRET: z.string().min(32, 'GUEST_PORTAL_SECRET must be at least 32 characters'),
  GUEST_PORTAL_LINK_TTL_DAYS: z.coerce.number().int().positive().default(3),
  GUEST_PORTAL_BASE_URL: z.string().default('http://localhost:5173'),

  // Notifications — delivering the guest portal link by email/SMS at booking
  // confirmation. "console" providers log the message instead of sending it,
  // so the platform is fully testable without a paid Postmark/Twilio account.
  EMAIL_PROVIDER: z.enum(['console', 'postmark']).default('console'),
  EMAIL_FROM_ADDRESS: z.string().default('reservations@example.com'),
  EMAIL_FROM_NAME: z.string().default('Hospitality SaaS'),
  POSTMARK_API_KEY: z.string().optional(),

  SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),

  FIELD_ENCRYPTION_KEY: z
    .string()
    .length(64, 'FIELD_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)'),

  CORS_ALLOWED_ORIGINS: z.string().default(''), // comma-separated

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

  ACCOUNT_LOCKOUT_THRESHOLD: z.coerce.number().int().positive().default(5),
  ACCOUNT_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),

  SENTRY_DSN: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Intentionally verbose at boot time only — never log secret values, just field names.
  const missing = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
  // eslint-disable-next-line no-console
  console.error(`\nInvalid environment configuration:\n  ${missing}\n`);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
