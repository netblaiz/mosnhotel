import { PrismaClient } from '@prisma/client';
import { isProduction } from './env';

// Prevent hot-reload connection storms in dev (tsx watch).
declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: isProduction ? ['error', 'warn'] : ['warn', 'error'],
  });

if (!isProduction) {
  global.__prisma = prisma;
}
