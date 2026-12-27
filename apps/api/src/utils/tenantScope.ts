import { prisma } from '../config/prisma';
import { ApiError } from './apiError';

/**
 * Guards every route that accepts a propertyId from the client: the property
 * must belong to the caller's tenant, otherwise it is reported as not found
 * (never "forbidden", which would confirm another tenant's property exists).
 */
export async function assertPropertyInTenant(tenantId: string, propertyId: string): Promise<void> {
  const property = await prisma.property.findFirst({ where: { id: propertyId, tenantId }, select: { id: true } });
  if (!property) throw ApiError.notFound('Property not found');
}