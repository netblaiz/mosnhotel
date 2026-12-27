import { env } from '../../../config/env';
import { logger } from '../../../config/logger';

export interface SmsMessage {
  to: string;
  body: string;
}

export interface SmsProvider {
  send(message: SmsMessage): Promise<{ success: boolean; providerMessageId?: string; error?: string }>;
}

class ConsoleSmsProvider implements SmsProvider {
  send(message: SmsMessage): Promise<{ success: boolean; providerMessageId?: string; error?: string }> {
    logger.info({ to: message.to, body: message.body }, '[console-sms-provider] would send SMS (no real provider configured)');
    return Promise.resolve({ success: true, providerMessageId: 'console-dev-mode' });
  }
}

/**
 * Twilio — https://www.twilio.com/docs/sms/send-messages
 * SMS is billed per message, which is exactly why it's gated behind its own
 * ModuleKey (GUEST_NOTIFICATIONS_SMS) separate from email — a tenant can
 * enable booking-confirmation emails for free and opt into SMS only if
 * they're willing to pay per message.
 */
class TwilioSmsProvider implements SmsProvider {
  async send(message: SmsMessage) {
    if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM_NUMBER) {
      logger.error('Twilio credentials are not fully set but SMS_PROVIDER=twilio');
      return { success: false, error: 'SMS provider not configured' };
    }

    try {
      const basicAuth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const body = new URLSearchParams({
        To: message.to,
        From: env.TWILIO_FROM_NUMBER,
        Body: message.body,
      });

      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });

      if (!res.ok) {
        const responseBody = await res.text();
        logger.error({ status: res.status, body: responseBody }, 'Twilio send failed');
        return { success: false, error: `Twilio responded ${res.status}` };
      }

      const data = (await res.json()) as { sid: string };
      return { success: true, providerMessageId: data.sid };
    } catch (err) {
      logger.error({ err }, 'Twilio send threw');
      return { success: false, error: 'SMS provider request failed' };
    }
  }
}

export function getSmsProvider(): SmsProvider {
  switch (env.SMS_PROVIDER) {
    case 'twilio':
      return new TwilioSmsProvider();
    case 'console':
    default:
      return new ConsoleSmsProvider();
  }
}
