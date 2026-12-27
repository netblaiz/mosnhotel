import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { recordAudit } from '../audit/audit.service';
import * as qrService from '../qr/qr.service';

// ============================================================================
// GUEST PORTAL — how a guest reaches their own check-in/checkout QR without a
// staff-style username/password login.
//
// At reservation creation, we mint one signed "portal token" per guest on the
// reservation — a JWT (HS256, GUEST_PORTAL_SECRET, distinct from both the
// staff auth secret and the QR signing secret) carrying only
// {tenantId, reservationId, guestId}. That token is embedded in a link
// (e.g. sent by email/SMS at booking confirmation) that opens the guest web
// app. It is NOT single-use like a check-in QR — a guest needs to be able to
// reopen the link throughout their stay — but it is long-lived-but-bounded
// (default 3 days past typical use) and scoped to exactly one
// reservation+guest, so leaking one link only exposes that one guest's own
// stay info, never anyone else's or any staff capability.
// ============================================================================

interface PortalTokenPayload {
  tenantId: string;
  reservationId: string;
  guestId: string;
  type: 'guest_portal';
}

export function generatePortalLink(tenantId: string, reservationId: string, guestId: string): { token: string; url: string } {
  const payload: PortalTokenPayload = { tenantId, reservationId, guestId, type: 'guest_portal' };
  const token = jwt.sign(payload, env.GUEST_PORTAL_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${env.GUEST_PORTAL_LINK_TTL_DAYS}d`,
    issuer: 'hospitality-saas',
  });
  const url = `${env.GUEST_PORTAL_BASE_URL}/stay?token=${encodeURIComponent(token)}`;
  return { token, url };
}

export function verifyPortalToken(rawToken: string): PortalTokenPayload {
  try {
    const payload = jwt.verify(rawToken, env.GUEST_PORTAL_SECRET, {
      algorithms: ['HS256'],
      issuer: 'hospitality-saas',
    }) as PortalTokenPayload & { iat: number; exp: number };

    if (payload.type !== 'guest_portal') {
      throw ApiError.unauthorized('Invalid access link');
    }
    return payload;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw ApiError.unauthorized('This link is invalid or has expired');
  }
}

export async function getMyStay(auth: { tenantId: string; reservationId: string; guestId: string }) {
  const reservation = await prisma.reservation.findFirst({
    where: { id: auth.reservationId, tenantId: auth.tenantId },
    include: {
      property: { select: { name: true, city: true, country: true, timezone: true } },
      roomType: { select: { name: true } },
      groupBooking: { select: { groupName: true } },
      guests: { where: { guestId: auth.guestId }, include: { guest: { select: { firstName: true, lastName: true } } } },
    },
  });

  if (!reservation || reservation.guests.length === 0) {
    throw ApiError.notFound('Reservation not found');
  }

  const guest = reservation.guests[0].guest;

  return {
    reservationId: reservation.id,
    status: reservation.status,
    guestFirstName: guest.firstName,
    guestLastName: guest.lastName,
    propertyName: reservation.property.name,
    propertyCity: reservation.property.city,
    roomTypeName: reservation.roomType.name,
    groupName: reservation.groupBooking?.groupName ?? null,
    checkInDate: reservation.checkInDate,
    checkOutDate: reservation.checkOutDate,
    actualCheckInAt: reservation.actualCheckInAt,
    actualCheckOutAt: reservation.actualCheckOutAt,
  };
}

/**
 * Guest self-service QR issuance, gated by reservation state so a guest can
 * only ever request the QR that makes sense for where they are in their
 * stay:
 *   - CHECK_IN: only before they've checked in
 *   - SECURITY_EXIT: only after front-desk checkout has already happened
 * ROOM_ACCESS and the staff-facing CHECK_OUT purpose are intentionally not
 * self-serviceable here — checkout itself is a front-desk-verified action.
 */
export async function requestSelfServiceQr(
  auth: { tenantId: string; reservationId: string; guestId: string },
  purpose: 'CHECK_IN' | 'SECURITY_EXIT',
) {
  const reservation = await prisma.reservation.findFirst({
    where: { id: auth.reservationId, tenantId: auth.tenantId },
  });
  if (!reservation) throw ApiError.notFound('Reservation not found');

  if (purpose === 'CHECK_IN' && !['PENDING', 'CONFIRMED'].includes(reservation.status)) {
    throw ApiError.conflict(`Check-in code is not available — current status: ${reservation.status}`);
  }
  if (purpose === 'SECURITY_EXIT' && reservation.status !== 'CHECKED_OUT') {
    throw ApiError.conflict('Exit code is only available after checkout has been completed at the front desk');
  }

  const result = await qrService.issueQrToken({
    tenantId: auth.tenantId,
    reservationId: auth.reservationId,
    guestId: auth.guestId,
    purpose,
    selfIssuedByGuestId: auth.guestId,
  });

  await recordAudit({
    tenantId: auth.tenantId,
    actorType: 'GUEST',
    actorId: auth.guestId,
    action: 'guest_portal.qr_requested',
    entityType: 'QrToken',
    entityId: result.qrTokenId,
    metadata: { purpose },
  });

  return { qrImage: result.qrImageDataUrl, expiresAt: result.expiresAt };
}
