import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';
import { recordAudit } from '../audit/audit.service';
import { getEmailProvider } from './providers/emailProvider';
import { getSmsProvider } from './providers/smsProvider';
import { buildGuestPortalLinkEmail, buildGuestPortalLinkSms } from './templates/guestPortalLink.template';

interface SendGuestPortalLinkInput {
  tenantId: string;
  guestId: string;
  propertyName: string;
  roomTypeName: string;
  checkInDate: Date;
  checkOutDate: Date;
  portalUrl: string;
}

export interface NotificationResult {
  guestId: string;
  emailSent: boolean;
  smsSent: boolean;
}

/**
 * Sends the guest-portal magic link by whichever channels the tenant has
 * enabled and the guest has contact details for. Failures here never throw
 * back to the caller — a booking must still succeed even if email/SMS
 * delivery fails, since the portal link is always also returned in the API
 * response for staff to share manually as a fallback.
 */
export async function sendGuestPortalLinkNotifications(input: SendGuestPortalLinkInput): Promise<NotificationResult> {
  const guest = await prisma.guest.findFirst({
    where: { id: input.guestId, tenantId: input.tenantId },
    select: { firstName: true, email: true, phone: true },
  });

  const result: NotificationResult = { guestId: input.guestId, emailSent: false, smsSent: false };
  if (!guest) return result;

  const [emailModule, smsModule] = await Promise.all([
    prisma.tenantModule.findUnique({
      where: { tenantId_moduleKey: { tenantId: input.tenantId, moduleKey: 'GUEST_NOTIFICATIONS_EMAIL' } },
    }),
    prisma.tenantModule.findUnique({
      where: { tenantId_moduleKey: { tenantId: input.tenantId, moduleKey: 'GUEST_NOTIFICATIONS_SMS' } },
    }),
  ]);

  const templateCtx = {
    guestFirstName: guest.firstName,
    propertyName: input.propertyName,
    roomTypeName: input.roomTypeName,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    portalUrl: input.portalUrl,
  };

  if (emailModule?.enabled && guest.email) {
    const { subject, html, text } = buildGuestPortalLinkEmail(templateCtx);
    const sendResult = await getEmailProvider().send({ to: guest.email, subject, html, text });
    result.emailSent = sendResult.success;

    await recordAudit({
      tenantId: input.tenantId,
      actorType: 'SYSTEM',
      action: sendResult.success ? 'notification.email.sent' : 'notification.email.failed',
      entityType: 'Guest',
      entityId: input.guestId,
      metadata: { error: sendResult.error },
    });

    if (!sendResult.success) {
      logger.warn({ guestId: input.guestId, error: sendResult.error }, 'Guest portal link email failed to send');
    }
  }

  if (smsModule?.enabled && guest.phone) {
    const body = buildGuestPortalLinkSms(templateCtx);
    const sendResult = await getSmsProvider().send({ to: guest.phone, body });
    result.smsSent = sendResult.success;

    await recordAudit({
      tenantId: input.tenantId,
      actorType: 'SYSTEM',
      action: sendResult.success ? 'notification.sms.sent' : 'notification.sms.failed',
      entityType: 'Guest',
      entityId: input.guestId,
      metadata: { error: sendResult.error },
    });

    if (!sendResult.success) {
      logger.warn({ guestId: input.guestId, error: sendResult.error }, 'Guest portal link SMS failed to send');
    }
  }

  return result;
}
