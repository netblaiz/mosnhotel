import { ModuleKey } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { recordAudit } from '../audit/audit.service';
import { invalidateModuleCache } from '../../middleware/module.middleware';

/**
 * Every ModuleKey the platform knows about, each with its enabled/disabled
 * state for this tenant — modules with no TenantModule row yet are reported
 * as disabled rather than omitted, so the admin UI always has a complete,
 * stable list to render toggles for.
 */
export async function listModules(tenantId: string) {
  const records = await prisma.tenantModule.findMany({ where: { tenantId } });
  const byKey = new Map(records.map((r) => [r.moduleKey, r]));

  return Object.values(ModuleKey).map((moduleKey) => {
    const record = byKey.get(moduleKey);
    return {
      moduleKey,
      enabled: record?.enabled ?? false,
      enabledAt: record?.enabledAt ?? null,
      disabledAt: record?.disabledAt ?? null,
    };
  });
}

export async function setModuleEnabled(input: {
  tenantId: string;
  moduleKey: ModuleKey;
  enabled: boolean;
  actorStaffId: string;
}) {
  const now = new Date();
  const record = await prisma.tenantModule.upsert({
    where: { tenantId_moduleKey: { tenantId: input.tenantId, moduleKey: input.moduleKey } },
    update: {
      enabled: input.enabled,
      enabledAt: input.enabled ? now : undefined,
      disabledAt: !input.enabled ? now : undefined,
    },
    create: {
      tenantId: input.tenantId,
      moduleKey: input.moduleKey,
      enabled: input.enabled,
      enabledAt: input.enabled ? now : undefined,
    },
  });

  await invalidateModuleCache(input.tenantId, input.moduleKey);

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: input.enabled ? 'tenant_module.enabled' : 'tenant_module.disabled',
    entityType: 'TenantModule',
    entityId: record.id,
    metadata: { moduleKey: input.moduleKey },
  });

  return record;
}