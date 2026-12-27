import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';

interface ListAccessLogsFilter {
  tenantId: string;
  propertyId?: string;
  checkpointType?: string;
  result?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

/**
 * Read-side query for the security/compliance dashboard — every scan attempt
 * (granted or denied) at every checkpoint, with the reason for any denial.
 * This is the artifact a hotel would pull up if asked "who exited through
 * security at 11:47pm on the 14th."
 */
export async function listAccessLogs(filter: ListAccessLogsFilter) {
  const where: Prisma.AccessLogWhereInput = {
    tenantId: filter.tenantId,
    propertyId: filter.propertyId,
    checkpointType: filter.checkpointType as never,
    result: filter.result as never,
    scannedAt: {
      gte: filter.from ? new Date(filter.from) : undefined,
      lte: filter.to ? new Date(filter.to) : undefined,
    },
  };

  const [items, total] = await Promise.all([
    prisma.accessLog.findMany({
      where,
      skip: (filter.page - 1) * filter.pageSize,
      take: filter.pageSize,
      orderBy: { scannedAt: 'desc' },
      include: {
        guest: { select: { id: true, firstName: true, lastName: true } },
        scannedByStaff: { select: { id: true, email: true } },
        reservation: { select: { id: true, roomId: true } },
      },
    }),
    prisma.accessLog.count({ where }),
  ]);

  return { items, total, page: filter.page, pageSize: filter.pageSize };
}
