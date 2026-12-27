import { NextFunction, Request, Response } from 'express';
import { ModuleKey } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { redis } from '../config/redis';

const CACHE_TTL_SECONDS = 60;

/**
 * Gates a route behind a tenant's enabled module set. PMS (properties, rooms,
 * reservations, guests, QR check-in/out) is always available — everything
 * else (POS, CRM, Channel Manager, Concierge, Revenue Mgmt, Review Mgmt,
 * Access Control hardware, Analytics, Group Booking) is opt-in per tenant
 * and billed accordingly. Cached briefly in Redis since this check runs on
 * every request to a gated route.
 */
export function requireModule(moduleKey: ModuleKey) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.auth) {
      next(ApiError.unauthorized());
      return;
    }

    const cacheKey = `tenant-module:${req.auth.tenantId}:${moduleKey}`;
    const cached = await redis.get(cacheKey);

    if (cached !== null) {
      if (cached === '1') return next();
      next(ApiError.forbidden(`The "${moduleKey}" module is not enabled for this account`));
      return;
    }

    const record = await prisma.tenantModule.findUnique({
      where: { tenantId_moduleKey: { tenantId: req.auth.tenantId, moduleKey } },
    });

    const enabled = record?.enabled ?? false;
    await redis.set(cacheKey, enabled ? '1' : '0', 'EX', CACHE_TTL_SECONDS);

    if (!enabled) {
      next(ApiError.forbidden(`The "${moduleKey}" module is not enabled for this account`));
      return;
    }
    next();
  };
}

export async function invalidateModuleCache(tenantId: string, moduleKey: ModuleKey): Promise<void> {
  await redis.del(`tenant-module:${tenantId}:${moduleKey}`);
}
