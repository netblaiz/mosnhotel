import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { maintenanceReference } from '../../utils/reference';
import { assertPropertyInTenant } from '../../utils/tenantScope';
import { recordAudit } from '../audit/audit.service';

type Status = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

/** 'active' = anything still needing attention (not completed or cancelled). */
export type MaintenanceStatusFilter = Status | 'active';

const ACTIVE: Status[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS'];

export interface ListMaintenanceInput {
  tenantId: string;
  propertyId?: string;
  status?: MaintenanceStatusFilter;
  priority?: Priority;
  page: number;
  pageSize: number;
}

export async function listMaintenance(input: ListMaintenanceInput) {
  if (input.propertyId) await assertPropertyInTenant(input.tenantId, input.propertyId);

  const scope: Prisma.MaintenanceRequestWhereInput = {
    tenantId: input.tenantId,
    ...(input.propertyId ? { propertyId: input.propertyId } : {}),
  };
  const where: Prisma.MaintenanceRequestWhereInput = {
    ...scope,
    ...(input.status === 'active' ? { status: { in: ACTIVE } } : input.status ? { status: input.status } : {}),
    ...(input.priority ? { priority: input.priority } : {}),
  };

  const [rows, total, grouped] = await Promise.all([
    prisma.maintenanceRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: { property: { select: { name: true } }, room: { select: { roomNumber: true } } },
    }),
    prisma.maintenanceRequest.count({ where }),
    // Header tiles: counts by status across the whole scope, ignoring the
    // status/priority filters so they don't change as you filter.
    prisma.maintenanceRequest.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
  ]);

  const counts: Record<Status, number> = { OPEN: 0, ASSIGNED: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;

  return {
    items: rows.map((r) => ({
      id: r.id,
      reference: maintenanceReference(r.id),
      title: r.title,
      description: r.description,
      priority: r.priority,
      status: r.status,
      assignedTo: r.assignedTo,
      propertyId: r.propertyId,
      propertyName: r.property.name,
      roomId: r.roomId,
      roomNumber: r.room?.roomNumber ?? null,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
    counts,
  };
}

export async function createMaintenance(input: {
  tenantId: string;
  actorStaffId: string;
  propertyId: string;
  roomId?: string;
  title: string;
  description?: string;
  priority: Priority;
}) {
  await assertPropertyInTenant(input.tenantId, input.propertyId);
  if (input.roomId) {
    const room = await prisma.room.findFirst({
      where: { id: input.roomId, tenantId: input.tenantId, propertyId: input.propertyId },
      select: { id: true },
    });
    if (!room) throw ApiError.badRequest('That room does not belong to this property');
  }

  const request = await prisma.maintenanceRequest.create({
    data: {
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      roomId: input.roomId,
      title: input.title,
      description: input.description,
      priority: input.priority,
      reportedByStaffId: input.actorStaffId,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'maintenance.reported',
    entityType: 'MaintenanceRequest',
    entityId: request.id,
    metadata: { priority: input.priority, roomId: input.roomId },
  });
  return { ...request, reference: maintenanceReference(request.id) };
}

export async function updateMaintenance(input: {
  tenantId: string;
  requestId: string;
  actorStaffId: string;
  patch: { status?: Status; priority?: Priority; assignedTo?: string | null };
}) {
  const existing = await prisma.maintenanceRequest.findFirst({
    where: { id: input.requestId, tenantId: input.tenantId },
  });
  if (!existing) throw ApiError.notFound('Maintenance request not found');

  const { patch } = input;
  const statusChanged = patch.status !== undefined && patch.status !== existing.status;

  const data: Prisma.MaintenanceRequestUpdateInput = {};
  if (patch.priority) data.priority = patch.priority;
  if (patch.assignedTo !== undefined) data.assignedTo = patch.assignedTo;
  if (statusChanged && patch.status) {
    data.status = patch.status;
    data.completedAt = patch.status === 'COMPLETED' ? new Date() : null;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.maintenanceRequest.update({ where: { id: existing.id }, data });

    // Keep the room's availability in step with the work being done, so the
    // dashboard's "maintenance" count reflects reality. Only rooms that are
    // free to take out of service are touched (never an occupied or
    // already-out-of-order room), and a room is only put back if this
    // request was what took it out and nothing else is still in progress.
    if (existing.roomId && statusChanged) {
      if (patch.status === 'IN_PROGRESS') {
        await tx.room.updateMany({
          where: { id: existing.roomId, tenantId: input.tenantId, status: { in: ['AVAILABLE', 'DIRTY'] } },
          data: { status: 'MAINTENANCE' },
        });
      } else if (existing.status === 'IN_PROGRESS') {
        const stillWorking = await tx.maintenanceRequest.count({
          where: { roomId: existing.roomId, tenantId: input.tenantId, status: 'IN_PROGRESS', id: { not: existing.id } },
        });
        if (stillWorking === 0) {
          await tx.room.updateMany({
            where: { id: existing.roomId, tenantId: input.tenantId, status: 'MAINTENANCE' },
            data: { status: 'AVAILABLE' },
          });
        }
      }
    }
    return result;
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'maintenance.updated',
    entityType: 'MaintenanceRequest',
    entityId: existing.id,
    metadata: { ...patch },
  });
  return { ...updated, reference: maintenanceReference(updated.id) };
}