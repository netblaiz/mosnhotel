import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { QrPurpose, QrTokenStatus, AccessResult, CheckpointType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { redis } from '../../config/redis';
import { env } from '../../config/env';
import { ApiError } from '../../utils/apiError';
import { randomNonce, sha256Hex } from '../../utils/crypto';
import { recordAudit } from '../audit/audit.service';

// ============================================================================
// QR TOKEN DESIGN
//
// The QR image encodes a compact, signed JWT (HS256, QR_SIGNING_SECRET) with:
//   - tenantId, reservationId, guestId, purpose
//   - nonce  : high-entropy, single-use identifier
//   - iat/exp: issued-at + short expiry window (this is the "timestamp" that
//              prevents reuse — a screenshot taken by an impersonator and
//              presented later, or a QR shared after the guest has already
//              checked in, will fail on expiry or on the nonce already being
//              consumed)
//
// On scan/verification, THREE independent checks must all pass:
//   1. Cryptographic signature + expiry (jwt.verify) — detects tampering or
//      a stale/expired code.
//   2. Redis atomic single-use claim (SET NX) — the nonce can only be
//      "claimed" once, even under concurrent scans at two doors at once.
//      This is checked BEFORE the DB write so it's fast and race-free.
//   3. DB QrToken row state == ACTIVE and purpose matches the checkpoint's
//      expected purpose — catches server-side revocations (e.g. staff
//      manually invalidated a lost/stolen phone's QR).
//
// Every verification attempt — success or failure — is written to AccessLog,
// which is what security staff and compliance audits review.
// ============================================================================

interface QrPayload {
  tenantId: string;
  reservationId: string;
  guestId: string;
  purpose: QrPurpose;
  nonce: string;
}

function ttlSecondsForPurpose(purpose: QrPurpose): number {
  switch (purpose) {
    case QrPurpose.CHECK_IN:
      return env.QR_CHECKIN_TTL_SECONDS;
    case QrPurpose.CHECK_OUT:
    case QrPurpose.SECURITY_EXIT:
      return env.QR_CHECKOUT_TTL_SECONDS;
    case QrPurpose.ROOM_ACCESS:
      return env.QR_ROOM_ACCESS_TTL_SECONDS;
    default:
      return 900;
  }
}

/**
 * Issues a new QR token for a reservation/guest + purpose. Any previously
 * ACTIVE token of the same purpose for this reservation is revoked first, so
 * a guest can never have two simultaneously-valid QR codes for the same
 * purpose (prevents one being shared while a fresh one is also issued).
 */
export async function issueQrToken(input: {
  tenantId: string;
  reservationId: string;
  guestId: string;
  purpose: QrPurpose;
  issuedByStaffId?: string;
  selfIssuedByGuestId?: string; // set when the guest requests their own QR via the guest portal
}): Promise<{ qrTokenId: string; qrImageDataUrl: string; qrValue: string; expiresAt: Date }> {
  const reservation = await prisma.reservation.findFirst({
    where: { id: input.reservationId, tenantId: input.tenantId },
  });
  if (!reservation) throw ApiError.notFound('Reservation not found');

  const guestOnReservation = await prisma.reservationGuest.findFirst({
    where: { reservationId: input.reservationId, guestId: input.guestId },
  });
  if (!guestOnReservation) {
    throw ApiError.badRequest('Guest is not associated with this reservation');
  }

  await prisma.qrToken.updateMany({
    where: {
      tenantId: input.tenantId,
      reservationId: input.reservationId,
      guestId: input.guestId,
      purpose: input.purpose,
      status: QrTokenStatus.ACTIVE,
    },
    data: { status: QrTokenStatus.REVOKED, revokedReason: 'Superseded by newly issued token' },
  });

  const nonce = randomNonce();
  const ttl = ttlSecondsForPurpose(input.purpose);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttl * 1000);

  const payload: QrPayload = {
    tenantId: input.tenantId,
    reservationId: input.reservationId,
    guestId: input.guestId,
    purpose: input.purpose,
    nonce,
  };

  const signedToken = jwt.sign(payload, env.QR_SIGNING_SECRET, {
    algorithm: 'HS256',
    expiresIn: ttl,
    issuer: 'hospitality-saas',
  });

  const qrTokenRecord = await prisma.qrToken.create({
    data: {
      tenantId: input.tenantId,
      reservationId: input.reservationId,
      guestId: input.guestId,
      purpose: input.purpose,
      nonce,
      tokenHash: sha256Hex(signedToken),
      issuedAt: now,
      expiresAt,
      status: QrTokenStatus.ACTIVE,
      usedByStaffId: input.issuedByStaffId,
    },
  });

  const qrImageDataUrl = await QRCode.toDataURL(signedToken, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 400,
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: input.issuedByStaffId ? 'STAFF' : input.selfIssuedByGuestId ? 'GUEST' : 'SYSTEM',
    actorId: input.issuedByStaffId ?? input.selfIssuedByGuestId,
    action: 'qr.issued',
    entityType: 'QrToken',
    entityId: qrTokenRecord.id,
    metadata: { purpose: input.purpose, reservationId: input.reservationId, expiresAt },
  });

  return { qrTokenId: qrTokenRecord.id, qrImageDataUrl, qrValue: signedToken, expiresAt };
}

interface VerifyInput {
  tenantId: string;
  scannedValue: string; // raw string decoded from the QR by the scanning device
  expectedPurpose: QrPurpose;
  checkpointType: CheckpointType;
  propertyId: string;
  scannedByStaffId?: string;
  deviceId?: string;
}

interface VerifyResult {
  granted: boolean;
  result: AccessResult;
  reservationId?: string;
  guestId?: string;
  message: string;
}

/**
 * Verifies a scanned QR at a physical checkpoint (front desk, room door,
 * security exit). This is the function that stands between "impersonator
 * with a screenshotted QR" and a granted access event.
 */
export async function verifyQrToken(input: VerifyInput): Promise<VerifyResult> {
  let payload: QrPayload & { iat: number; exp: number };

  try {
    payload = jwt.verify(input.scannedValue, env.QR_SIGNING_SECRET, {
      algorithms: ['HS256'],
      issuer: 'hospitality-saas',
    }) as QrPayload & { iat: number; exp: number };
  } catch (err) {
    const isExpired = err instanceof jwt.TokenExpiredError;
    await logAccessAttempt(input, {
      result: isExpired ? AccessResult.DENIED_EXPIRED : AccessResult.DENIED_INVALID_SIGNATURE,
    });
    return {
      granted: false,
      result: isExpired ? AccessResult.DENIED_EXPIRED : AccessResult.DENIED_INVALID_SIGNATURE,
      message: isExpired ? 'QR code has expired' : 'QR code signature invalid — possible tampering',
    };
  }

  if (payload.tenantId !== input.tenantId) {
    await logAccessAttempt(input, { result: AccessResult.DENIED_INVALID_SIGNATURE });
    return { granted: false, result: AccessResult.DENIED_INVALID_SIGNATURE, message: 'QR code invalid for this property' };
  }

  if (payload.purpose !== input.expectedPurpose) {
    await logAccessAttempt(input, {
      result: AccessResult.DENIED_WRONG_PURPOSE,
      reservationId: payload.reservationId,
      guestId: payload.guestId,
    });
    return {
      granted: false,
      result: AccessResult.DENIED_WRONG_PURPOSE,
      message: `This QR code is for ${payload.purpose}, not ${input.expectedPurpose}`,
    };
  }

  // Atomic single-use claim. If this SET fails (key already exists), the
  // nonce has already been consumed by a prior scan — reject immediately,
  // race-free even with two simultaneous scans of a screenshotted code.
  const claimKey = `qr-nonce:${payload.nonce}`;
  const claimed = await redis.set(claimKey, '1', 'EX', 3600, 'NX');

  if (claimed === null) {
    await logAccessAttempt(input, {
      result: AccessResult.DENIED_REUSED,
      reservationId: payload.reservationId,
      guestId: payload.guestId,
    });
    return { granted: false, result: AccessResult.DENIED_REUSED, message: 'QR code has already been used' };
  }

  const qrTokenRecord = await prisma.qrToken.findUnique({ where: { nonce: payload.nonce } });

  if (!qrTokenRecord || qrTokenRecord.status !== QrTokenStatus.ACTIVE) {
    await logAccessAttempt(input, {
      result: qrTokenRecord?.status === QrTokenStatus.REVOKED ? AccessResult.DENIED_REVOKED : AccessResult.DENIED_REUSED,
      reservationId: payload.reservationId,
      guestId: payload.guestId,
      qrTokenId: qrTokenRecord?.id,
    });
    return {
      granted: false,
      result: qrTokenRecord?.status === QrTokenStatus.REVOKED ? AccessResult.DENIED_REVOKED : AccessResult.DENIED_REUSED,
      message: 'QR code is not valid',
    };
  }

  await prisma.qrToken.update({
    where: { id: qrTokenRecord.id },
    data: { status: QrTokenStatus.USED, usedAt: new Date(), usedByStaffId: input.scannedByStaffId },
  });

  await logAccessAttempt(input, {
    result: AccessResult.GRANTED,
    reservationId: payload.reservationId,
    guestId: payload.guestId,
    qrTokenId: qrTokenRecord.id,
  });

  return {
    granted: true,
    result: AccessResult.GRANTED,
    reservationId: payload.reservationId,
    guestId: payload.guestId,
    message: 'Access granted',
  };
}

async function logAccessAttempt(
  input: VerifyInput,
  extra: { result: AccessResult; reservationId?: string; guestId?: string; qrTokenId?: string },
): Promise<void> {
  await prisma.accessLog.create({
    data: {
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      qrTokenId: extra.qrTokenId,
      reservationId: extra.reservationId,
      guestId: extra.guestId,
      checkpointType: input.checkpointType,
      result: extra.result,
      scannedByStaffId: input.scannedByStaffId,
      deviceId: input.deviceId,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: input.scannedByStaffId ? 'STAFF' : 'SYSTEM',
    actorId: input.scannedByStaffId,
    action: `qr.verify.${extra.result.toLowerCase()}`,
    entityType: 'AccessLog',
    metadata: { checkpointType: input.checkpointType, deviceId: input.deviceId },
  });
}

export async function revokeQrToken(tenantId: string, qrTokenId: string, reason: string): Promise<void> {
  await prisma.qrToken.updateMany({
    where: { id: qrTokenId, tenantId, status: QrTokenStatus.ACTIVE },
    data: { status: QrTokenStatus.REVOKED, revokedReason: reason },
  });
}
