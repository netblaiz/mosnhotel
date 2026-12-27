import { Prisma, ReservationSource } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { recordAudit } from '../audit/audit.service';
import { generatePortalLink } from '../guest-portal/guestPortal.service';
import { sendGuestPortalLinkNotifications } from '../notifications/notification.service';

interface RoomLineInput {
  roomTypeId: string;
  guestIds: string[];
  primaryGuestId: string;
  checkInDate: string;
  checkOutDate: string;
  rateAmount: number;
  currency: string;
  adults: number;
  children: number;
}

interface CreateReservationInput extends RoomLineInput {
  tenantId: string;
  propertyId: string;
  source?: ReservationSource;
  groupBookingId?: string;
  actorStaffId: string;
}

async function assertGuestsBelongToTenant(tenantId: string, guestIds: string[]) {
  const count = await prisma.guest.count({ where: { tenantId, id: { in: guestIds } } });
  if (count !== guestIds.length) {
    throw ApiError.badRequest('One or more guests were not found for this tenant');
  }
}

export async function createReservation(input: CreateReservationInput) {
  await assertGuestsBelongToTenant(input.tenantId, input.guestIds);

  const [roomType, property] = await Promise.all([
    prisma.roomType.findFirst({
      where: { id: input.roomTypeId, tenantId: input.tenantId, propertyId: input.propertyId },
    }),
    prisma.property.findFirst({ where: { id: input.propertyId, tenantId: input.tenantId } }),
  ]);
  if (!roomType) throw ApiError.notFound('Room type not found for this property');
  if (!property) throw ApiError.notFound('Property not found');

  const reservation = await prisma.reservation.create({
    data: {
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      roomTypeId: input.roomTypeId,
      groupBookingId: input.groupBookingId,
      checkInDate: new Date(input.checkInDate),
      checkOutDate: new Date(input.checkOutDate),
      rateAmount: new Prisma.Decimal(input.rateAmount),
      currency: input.currency,
      adults: input.adults,
      children: input.children,
      source: input.source ?? ReservationSource.DIRECT,
      status: 'CONFIRMED',
      guests: {
        create: input.guestIds.map((guestId) => ({
          guestId,
          isPrimary: guestId === input.primaryGuestId,
        })),
      },
    },
    include: { guests: true },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'reservation.created',
    entityType: 'Reservation',
    entityId: reservation.id,
    metadata: { propertyId: input.propertyId, groupBookingId: input.groupBookingId },
  });

  // One self-service portal link per guest on the reservation — this is what
  // gets sent via email/SMS at booking confirmation so each guest can reach
  // their own check-in QR without a staff-style login.
  const guestPortalLinks = input.guestIds.map((guestId) => ({
    guestId,
    url: generatePortalLink(input.tenantId, reservation.id, guestId).url,
  }));

  // Best-effort delivery — failures are logged/audited but never block the
  // booking itself; guestPortalLinks above is always returned as a fallback.
  const notifications = await Promise.all(
    guestPortalLinks.map(({ guestId, url }) =>
      sendGuestPortalLinkNotifications({
        tenantId: input.tenantId,
        guestId,
        propertyName: property.name,
        roomTypeName: roomType.name,
        checkInDate: reservation.checkInDate,
        checkOutDate: reservation.checkOutDate,
        portalUrl: url,
      }).catch(() => ({ guestId, emailSent: false, smsSent: false })),
    ),
  );

  return { ...reservation, guestPortalLinks, notifications };
}

interface CreateGroupBookingInput {
  tenantId: string;
  propertyId: string;
  groupName: string;
  leadGuestId?: string;
  notes?: string;
  rooms: RoomLineInput[];
  actorStaffId: string;
}

/**
 * Creates a GroupBooking envelope plus one Reservation per room line, all in
 * a single DB transaction — either the whole group books cleanly or none of
 * it does (avoids partially-created groups on a mid-batch failure).
 */
export async function createGroupBooking(input: CreateGroupBookingInput) {
  const allGuestIds = Array.from(new Set(input.rooms.flatMap((r) => r.guestIds)));
  await assertGuestsBelongToTenant(input.tenantId, allGuestIds);

  const property = await prisma.property.findFirst({ where: { id: input.propertyId, tenantId: input.tenantId } });
  if (!property) throw ApiError.notFound('Property not found');

  const result = await prisma.$transaction(async (tx) => {
    const group = await tx.groupBooking.create({
      data: {
        tenantId: input.tenantId,
        propertyId: input.propertyId,
        groupName: input.groupName,
        leadGuestId: input.leadGuestId,
        notes: input.notes,
        totalRooms: input.rooms.length,
        status: 'CONFIRMED',
      },
    });

    const reservations = [];
    for (const room of input.rooms) {
      const roomType = await tx.roomType.findFirst({
        where: { id: room.roomTypeId, tenantId: input.tenantId, propertyId: input.propertyId },
      });
      if (!roomType) {
        throw ApiError.notFound(`Room type ${room.roomTypeId} not found for this property`);
      }

      const reservation = await tx.reservation.create({
        data: {
          tenantId: input.tenantId,
          propertyId: input.propertyId,
          groupBookingId: group.id,
          roomTypeId: room.roomTypeId,
          checkInDate: new Date(room.checkInDate),
          checkOutDate: new Date(room.checkOutDate),
          rateAmount: new Prisma.Decimal(room.rateAmount),
          currency: room.currency,
          adults: room.adults,
          children: room.children,
          source: 'GROUP',
          status: 'CONFIRMED',
          guests: {
            create: room.guestIds.map((guestId) => ({
              guestId,
              isPrimary: guestId === room.primaryGuestId,
            })),
          },
        },
      });
      reservations.push({ reservation, roomTypeName: roomType.name });
    }

    return { group, reservations };
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'group_booking.created',
    entityType: 'GroupBooking',
    entityId: result.group.id,
    metadata: { roomCount: result.reservations.length },
  });

  const reservationsWithLinks = await Promise.all(
    result.reservations.map(async ({ reservation, roomTypeName }, i) => {
      const guestPortalLinks = input.rooms[i].guestIds.map((guestId) => ({
        guestId,
        url: generatePortalLink(input.tenantId, reservation.id, guestId).url,
      }));

      const notifications = await Promise.all(
        guestPortalLinks.map(({ guestId, url }) =>
          sendGuestPortalLinkNotifications({
            tenantId: input.tenantId,
            guestId,
            propertyName: property.name,
            roomTypeName,
            checkInDate: reservation.checkInDate,
            checkOutDate: reservation.checkOutDate,
            portalUrl: url,
          }).catch(() => ({ guestId, emailSent: false, smsSent: false })),
        ),
      );

      return { ...reservation, guestPortalLinks, notifications };
    }),
  );

  return { group: result.group, reservations: reservationsWithLinks };
}

export async function getReservation(tenantId: string, reservationId: string) {
  const reservation = await prisma.reservation.findFirst({
    where: { id: reservationId, tenantId },
    include: {
      guests: { include: { guest: { select: { id: true, firstName: true, lastName: true } } } },
      room: true,
      roomType: true,
      groupBooking: true,
    },
  });
  if (!reservation) throw ApiError.notFound('Reservation not found');
  return reservation;
}

export async function listReservations(
  tenantId: string,
  filters: { propertyId?: string; status?: string; page: number; pageSize: number },
) {
  const where: Prisma.ReservationWhereInput = {
    tenantId,
    propertyId: filters.propertyId,
    status: filters.status as never,
  };

  const [items, total] = await Promise.all([
    prisma.reservation.findMany({
      where,
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      orderBy: { checkInDate: 'desc' },
      include: { guests: { include: { guest: { select: { id: true, firstName: true, lastName: true } } } } },
    }),
    prisma.reservation.count({ where }),
  ]);

  return { items, total, page: filters.page, pageSize: filters.pageSize };
}
