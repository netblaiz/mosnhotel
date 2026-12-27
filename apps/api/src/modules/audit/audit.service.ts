import { ActorType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';

interface AuditEntry {
  tenantId: string;
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

/**
 * OWASP A09 (Security Logging & Monitoring Failures): every sensitive action
 * — login, PII read, reservation status change, QR issuance/verification,
 * access checkpoint scans, module toggles — is recorded here. Append-only by
 * convention (no update/delete exposed for this model at the API layer).
 *
 * Logging failures are swallowed (never block the primary business action on
 * an audit-log write failure) but reported to the application logger so
 * monitoring can alert on it.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: entry.tenantId,
        actorType: entry.actorType,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        metadata: entry.metadata as never,
      },
    });
  } catch (err) {
    logger.error({ err, entry }, 'Failed to write audit log entry');
  }
}
