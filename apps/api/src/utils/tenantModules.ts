import { prisma } from '../config/prisma';

/** Optional modules the tenant has switched on. Core features aren't listed. */
export async function getEnabledModules(tenantId: string): Promise<string[]> {
  const rows = await prisma.tenantModule.findMany({
    where: { tenantId, enabled: true },
    select: { moduleKey: true },
  });
  return rows.map((r) => r.moduleKey);
}