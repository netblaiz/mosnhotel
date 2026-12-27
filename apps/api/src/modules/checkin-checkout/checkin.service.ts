import { CheckpointType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { decryptField } from '../../utils/crypto';
import { recordAudit } from '../audit/audit.service';
import * as qrService from '../qr/qr.service';

interface CheckInInput {
  tenantId: string;
  propertyId: string;
  scannedValue: string;
  staffId: string;
  deviceId?: string;
}

/**
 * Front-desk check-in flow: the guest presents their QR (from the guest app),
 * staff scans it, and — only if the QR is cryptographically valid, unexpired,
 * and unused — the guest's profile is retrieved and the reservation is moved
 * to CHECKED_IN. This is the "unique QR guest app" selling point: no manual
 * lookup, no ID re-typing, and no risk of a stale/reused code impersonating
 * a different guest.
 */
export async function checkInViaQr(input: CheckInInput) {
  const result = await qrService.verifyQrToken({
    tenantId: input.tenantId,
    scannedValue: input.scannedValue,
    expectedPurpose: 'CHECK_IN',
    checkpointType: CheckpointType.FRONT_DESK,
    propertyId: input.propertyId,
    scannedByStaffId: input.staffId,
    deviceId: input.deviceId,
  });

  if (!result.granted || !result.reservationId || !result.guestId) {
    throw ApiError.forbidden(result.message);
  }

  const reservation = await prisma.reservation.findFirst({
    where: { id: result.reservationId, tenantId: input.tenantId },
  });
  if (!reservation) throw ApiError.notFound('Reservation not found');

  if (reservation.status === 'CHECKED_IN') {
    throw ApiError.conflict('Reservation is already checked in');
  }
  if (reservation.status === 'CANCELLED' || reservation.status === 'CHECKED_OUT') {
    throw ApiError.conflict(`Reservation cannot be checked in — current status: ${reservation.status}`);
  }

  const updated = await prisma.reservation.update({
    where: { id: reservation.id },
    data: { status: 'CHECKED_IN', actualCheckInAt: new Date() },
  });

  const guest = await prisma.guest.findFirst({ where: { id: result.guestId, tenantId: input.tenantId } });
  if (!guest) throw ApiError.notFound('Guest not found');

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.staffId,
    action: 'reservation.checked_in',
    entityType: 'Reservation',
    entityId: reservation.id,
  });

  // If this group's config also uses group bookings, reflect partial/full check-in status.
  if (updated.groupBookingId) {
    await syncGroupBookingStatus(updated.groupBookingId);
  }

  return {
    reservation: updated,
    guest: {
      id: guest.id,
      firstName: guest.firstName,
      lastName: guest.lastName,
      nationality: guest.nationality,
      idDocumentType: guest.idDocumentType,
      idDocumentNumber: guest.idDocumentNumberEnc ? decryptField(guest.idDocumentNumberEnc) : null,
      dateOfBirth: guest.dateOfBirthEnc ? decryptField(guest.dateOfBirthEnc) : null,
    },
  };
}

interface CheckOutInput {
  tenantId: string;
  propertyId: string;
  scannedValue: string;
  checkpointType: 'FRONT_DESK' | 'SECURITY_EXIT';
  staffId: string;
  deviceId?: string;
}

/**
 * Checkout flow. Distinct from front-desk checkout, a SECURITY_EXIT scan at
 * a physical security point (e.g. lobby turnstile, gated exit) is treated as
 * a "checkout confirmation" — it does not itself change the reservation
 * status but produces a clear GRANTED/DENIED AccessLog entry for security
 * staff, using a SECURITY_EXIT-purpose QR issued at front-desk checkout.
 */
export async function checkOutViaQr(input: CheckOutInput) {
  const purpose = input.checkpointType === 'SECURITY_EXIT' ? 'SECURITY_EXIT' : 'CHECK_OUT';

  const result = await qrService.verifyQrToken({
    tenantId: input.tenantId,
    scannedValue: input.scannedValue,
    expectedPurpose: purpose,
    checkpointType: input.checkpointType === 'SECURITY_EXIT' ? CheckpointType.SECURITY_EXIT : CheckpointType.FRONT_DESK,
    propertyId: input.propertyId,
    scannedByStaffId: input.staffId,
    deviceId: input.deviceId,
  });

  if (!result.granted || !result.reservationId) {
    // For a security checkpoint, a denial is still a "successful" API call —
    // the caller renders it as an access-denied confirmation.
    return { confirmed: false, message: result.message, reservation: null };
  }

  if (input.checkpointType === 'SECURITY_EXIT') {
    // Security exit confirms departure; it doesn't itself flip reservation
    // status (that already happened at front-desk checkout).
    return { confirmed: true, message: 'Checkout confirmed at security checkpoint', reservationId: result.reservationId };
  }

  const reservation = await prisma.reservation.findFirst({
    where: { id: result.reservationId, tenantId: input.tenantId },
  });
  if (!reservation) throw ApiError.notFound('Reservation not found');

  if (reservation.status !== 'CHECKED_IN') {
    throw ApiError.conflict(`Reservation cannot be checked out — current status: ${reservation.status}`);
  }

  const updated = await prisma.reservation.update({
    where: { id: reservation.id },
    data: { status: 'CHECKED_OUT', actualCheckOutAt: new Date() },
  });

  // Automatically issue a SECURITY_EXIT QR so the guest can confirm departure
  // at a physical security checkpoint on the way out, without staff re-issuing it.
  const securityQr = await qrService.issueQrToken({
    tenantId: input.tenantId,
    reservationId: updated.id,
    guestId: result.guestId!,
    purpose: 'SECURITY_EXIT',
    issuedByStaffId: input.staffId,
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.staffId,
    action: 'reservation.checked_out',
    entityType: 'Reservation',
    entityId: reservation.id,
  });

  if (updated.groupBookingId) {
    await syncGroupBookingStatus(updated.groupBookingId);
  }

  return {
    confirmed: true,
    message: 'Checked out successfully',
    reservation: updated,
    securityExitQr: {
      qrTokenId: securityQr.qrTokenId,
      qrImage: securityQr.qrImageDataUrl,
      qrValue: securityQr.qrValue,
      expiresAt: securityQr.expiresAt,
    },
  };
}

async function syncGroupBookingStatus(groupBookingId: string): Promise<void> {
  const reservations = await prisma.reservation.findMany({ where: { groupBookingId } });
  const allCheckedIn = reservations.every((r) => r.status === 'CHECKED_IN' || r.status === 'CHECKED_OUT');
  const allCheckedOut = reservations.every((r) => r.status === 'CHECKED_OUT');
  const anyCheckedIn = reservations.some((r) => r.status === 'CHECKED_IN' || r.status === 'CHECKED_OUT');

  let status: 'CONFIRMED' | 'PARTIALLY_CHECKED_IN' | 'CHECKED_IN' | 'CHECKED_OUT' = 'CONFIRMED';
  if (allCheckedOut) status = 'CHECKED_OUT';
  else if (allCheckedIn) status = 'CHECKED_IN';
  else if (anyCheckedIn) status = 'PARTIALLY_CHECKED_IN';

  await prisma.groupBooking.update({ where: { id: groupBookingId }, data: { status } });
}
