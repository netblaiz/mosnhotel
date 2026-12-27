import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { decryptField, encryptField } from '../../utils/crypto';
import { recordAudit } from '../audit/audit.service';

interface CreateGuestInput {
  tenantId: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  nationality?: string;
  dateOfBirth?: string;
  idDocumentType?: string;
  idDocumentNumber?: string;
  consentGiven: boolean;
  marketingOptIn: boolean;
  actorStaffId?: string;
}

// Default retention window post-checkout for guest PII, per typical
// hospitality/hotel-registration recordkeeping requirements. Configurable
// per tenant/jurisdiction in a later iteration (docs/COMPLIANCE.md).
const DEFAULT_RETENTION_DAYS = 365 * 2;

export async function createGuest(input: CreateGuestInput) {
  const guest = await prisma.guest.create({
    data: {
      tenantId: input.tenantId,
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      phone: input.phone,
      nationality: input.nationality,
      dateOfBirthEnc: input.dateOfBirth ? encryptField(input.dateOfBirth) : undefined,
      idDocumentType: input.idDocumentType,
      idDocumentNumberEnc: input.idDocumentNumber ? encryptField(input.idDocumentNumber) : undefined,
      consentGivenAt: input.consentGiven ? new Date() : undefined,
      marketingOptIn: input.marketingOptIn,
      dataRetentionUntil: new Date(Date.now() + DEFAULT_RETENTION_DAYS * 86_400_000),
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: input.actorStaffId ? 'STAFF' : 'GUEST',
    actorId: input.actorStaffId,
    action: 'guest.created',
    entityType: 'Guest',
    entityId: guest.id,
  });

  return sanitizeGuest(guest);
}

/**
 * Returns guest data with PII fields decrypted. Callers MUST be authorized
 * via requirePermission('guest:read_pii') at the route layer — this function
 * itself does not re-check permissions, so never call it from a context
 * without that guard. Every call is audit-logged since decrypting PII is a
 * sensitive action in its own right (OWASP A01/A09).
 */
export async function getGuestWithPii(tenantId: string, guestId: string, actorStaffId: string) {
  const guest = await prisma.guest.findFirst({ where: { id: guestId, tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');

  await recordAudit({
    tenantId,
    actorType: 'STAFF',
    actorId: actorStaffId,
    action: 'guest.pii.read',
    entityType: 'Guest',
    entityId: guest.id,
  });

  return {
    id: guest.id,
    firstName: guest.firstName,
    lastName: guest.lastName,
    email: guest.email,
    phone: guest.phone,
    nationality: guest.nationality,
    dateOfBirth: guest.dateOfBirthEnc ? decryptField(guest.dateOfBirthEnc) : null,
    idDocumentType: guest.idDocumentType,
    idDocumentNumber: guest.idDocumentNumberEnc ? decryptField(guest.idDocumentNumberEnc) : null,
  };
}

/**
 * Non-PII search/list — used by staff UIs for things like the guest picker
 * in the reservation-creation form. Never returns encrypted fields.
 */
export async function listGuests(tenantId: string, search?: string) {
  const guests = await prisma.guest.findMany({
    where: {
      tenantId,
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return guests.map(sanitizeGuest);
}

export async function getGuest(tenantId: string, guestId: string) {
  const guest = await prisma.guest.findFirst({ where: { id: guestId, tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');
  return sanitizeGuest(guest);
}

// Non-PII summary view — safe default for list views, room-door displays, etc.
function sanitizeGuest(guest: {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
}) {
  return {
    id: guest.id,
    firstName: guest.firstName,
    lastName: guest.lastName,
    email: guest.email,
    phone: guest.phone,
  };
}