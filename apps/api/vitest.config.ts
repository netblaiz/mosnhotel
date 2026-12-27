import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 15000,
    // config/env.ts refuses to start without these, and some modules read it
    // at import time. Add any newly required variable HERE, not in each test.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/test',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
      JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
      QR_SIGNING_SECRET: 'test_qr_signing_secret_at_least_32_characters',
      GUEST_PORTAL_SECRET: 'test_guest_portal_secret_at_least_32_characters',
      FIELD_ENCRYPTION_KEY: '0'.repeat(64),
    },
  },
});