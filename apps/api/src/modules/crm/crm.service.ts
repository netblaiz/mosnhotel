import { GuestNoteCategory, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { recordAudit } from '../audit/audit.service';
import { stayNights } from '../dashboard/dashboard.calc';

/**
 * Aggregated view for a staff-facing guest profile screen: core guest info,
 * stay history derived from Reservation (not duplicated anywhere), notes,
 * tags, preferences, and a few computed stats. This is deliberately a
 * read-side composition rather than a denormalized/cached table — stats
 * are always correct, at the cost of a few extra queries per profile view
 * (acceptable for a staff-facing detail screen, not a hot path).
 */
export async function getGuestProfile(tenantId: string, guestId: string) {
  const guest = await prisma.guest.findFirst({ where: { id: guestId, tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');

  const [reservations, notes, tagAssignments, preferences] = await Promise.all([
    prisma.reservationGuest.findMany({
      where: { guestId },
      include: {
        reservation: {
          select: {
            id: true,
            status: true,
            checkInDate: true,
            checkOutDate: true,
            rateAmount: true,
            currency: true,
            property: { select: { name: true } },
            roomType: { select: { name: true } },
          },
        },
      },
      orderBy: { reservation: { checkInDate: 'desc' } },
    }),
    prisma.guestNote.findMany({
      where: { tenantId, guestId },
      orderBy: { createdAt: 'desc' },
      include: { authorStaff: { select: { id: true, email: true } } },
    }),
    prisma.guestTagAssignment.findMany({
      where: { tenantId, guestId },
      include: { tag: true },
    }),
    prisma.guestPreference.findMany({ where: { tenantId, guestId } }),
  ]);

  const completedStays = reservations.filter((rg) => rg.reservation.status === 'CHECKED_OUT');
  // rateAmount is the NIGHTLY rate, so a stay is worth rate × nights.
  const lifetimeValue = completedStays.reduce(
    (sum, rg) => sum + Number(rg.reservation.rateAmount) * stayNights(rg.reservation),
    0,
  );
  const lastStay = completedStays[0]?.reservation.checkOutDate ?? null;

  return {
    guest: {
      id: guest.id,
      firstName: guest.firstName,
      lastName: guest.lastName,
      email: guest.email,
      phone: guest.phone,
      nationality: guest.nationality,
    },
    stats: {
      totalStays: completedStays.length,
      totalReservations: reservations.length,
      lifetimeValue,
      lastStayCheckedOutAt: lastStay,
    },
    stayHistory: reservations.map((rg) => ({
      reservationId: rg.reservation.id,
      status: rg.reservation.status,
      propertyName: rg.reservation.property.name,
      roomTypeName: rg.reservation.roomType.name,
      checkInDate: rg.reservation.checkInDate,
      checkOutDate: rg.reservation.checkOutDate,
      rateAmount: rg.reservation.rateAmount,
      currency: rg.reservation.currency,
    })),
    notes: notes.map((n) => ({
      id: n.id,
      category: n.category,
      body: n.body,
      authorEmail: n.authorStaff?.email ?? null,
      createdAt: n.createdAt,
    })),
    tags: tagAssignments.map((a) => ({ id: a.tag.id, name: a.tag.name, color: a.tag.color })),
    preferences: preferences.map((p) => ({ key: p.key, value: p.value, updatedAt: p.updatedAt })),
  };
}

export async function addNote(input: {
  tenantId: string;
  guestId: string;
  authorStaffId: string;
  category: GuestNoteCategory;
  body: string;
}) {
  const guest = await prisma.guest.findFirst({ where: { id: input.guestId, tenantId: input.tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');

  const note = await prisma.guestNote.create({
    data: {
      tenantId: input.tenantId,
      guestId: input.guestId,
      authorStaffId: input.authorStaffId,
      category: input.category,
      body: input.body,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.authorStaffId,
    action: 'crm.note.added',
    entityType: 'Guest',
    entityId: input.guestId,
    metadata: { category: input.category },
  });

  return note;
}

export function listTags(tenantId: string) {
  return prisma.tag.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
}

export async function addTagToGuest(input: { tenantId: string; guestId: string; tagName: string; actorStaffId: string; color?: string }) {
  const guest = await prisma.guest.findFirst({ where: { id: input.guestId, tenantId: input.tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');

  const tag = await prisma.tag.upsert({
    where: { tenantId_name: { tenantId: input.tenantId, name: input.tagName } },
    update: {},
    create: { tenantId: input.tenantId, name: input.tagName, color: input.color },
  });

  const assignment = await prisma.guestTagAssignment.upsert({
    where: { guestId_tagId: { guestId: input.guestId, tagId: tag.id } },
    update: {},
    create: {
      tenantId: input.tenantId,
      guestId: input.guestId,
      tagId: tag.id,
      assignedByStaffId: input.actorStaffId,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'crm.tag.assigned',
    entityType: 'Guest',
    entityId: input.guestId,
    metadata: { tagName: input.tagName },
  });

  return { ...assignment, tag };
}

export async function removeTagFromGuest(tenantId: string, guestId: string, tagId: string, actorStaffId: string) {
  await prisma.guestTagAssignment.deleteMany({ where: { tenantId, guestId, tagId } });

  await recordAudit({
    tenantId,
    actorType: 'STAFF',
    actorId: actorStaffId,
    action: 'crm.tag.removed',
    entityType: 'Guest',
    entityId: guestId,
    metadata: { tagId },
  });
}

export async function upsertPreference(input: {
  tenantId: string;
  guestId: string;
  key: string;
  value: string;
  actorStaffId: string;
}) {
  const guest = await prisma.guest.findFirst({ where: { id: input.guestId, tenantId: input.tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');

  const preference = await prisma.guestPreference.upsert({
    where: { guestId_key: { guestId: input.guestId, key: input.key } },
    update: { value: input.value, updatedByStaffId: input.actorStaffId },
    create: {
      tenantId: input.tenantId,
      guestId: input.guestId,
      key: input.key,
      value: input.value,
      updatedByStaffId: input.actorStaffId,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'crm.preference.updated',
    entityType: 'Guest',
    entityId: input.guestId,
    metadata: { key: input.key },
  });

  return preference;
}

/**
 * Lightweight segmentation — filter guests by tag and/or a minimum number of
 * completed stays. Deliberately simple for this milestone; a proper
 * query-builder-style segmentation UI is a natural follow-up once there's
 * real demand for more complex filters.
 */
export async function listGuestsBySegment(tenantId: string, filters: { tagName?: string; minStays?: number }) {
  const where: Prisma.GuestWhereInput = { tenantId };

  if (filters.tagName) {
    where.tagAssignments = { some: { tag: { name: filters.tagName } } };
  }

  const guests = await prisma.guest.findMany({
    where,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      reservationGuests: {
        select: { reservation: { select: { status: true } } },
      },
    },
  });

  const withStayCounts = guests.map((g) => ({
    id: g.id,
    firstName: g.firstName,
    lastName: g.lastName,
    email: g.email,
    completedStays: g.reservationGuests.filter((rg) => rg.reservation.status === 'CHECKED_OUT').length,
  }));

  const filtered =
    filters.minStays !== undefined ? withStayCounts.filter((g) => g.completedStays >= filters.minStays!) : withStayCounts;

  return filtered;
}