import { env } from '../../../config/env';
import { logger } from '../../../config/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ success: boolean; providerMessageId?: string; error?: string }>;
}

/**
 * Default provider — logs the message instead of sending it. This means the
 * whole booking-confirmation flow is testable end-to-end without a paid
 * Postmark/SES account: just watch the API server logs.
 */
class ConsoleEmailProvider implements EmailProvider {
  send(message: EmailMessage): Promise<{ success: boolean; providerMessageId?: string; error?: string }> {
    logger.info(
      { to: message.to, subject: message.subject, textPreview: message.text.slice(0, 200) },
      '[console-email-provider] would send email (no real provider configured)',
    );
    return Promise.resolve({ success: true, providerMessageId: 'console-dev-mode' });
  }
}

/**
 * Postmark — a straightforward REST API, good default choice for
 * transactional (non-marketing) email like booking confirmations.
 * https://postmarkapp.com/developer/api/email-api
 */
class PostmarkEmailProvider implements EmailProvider {
  async send(message: EmailMessage) {
    if (!env.POSTMARK_API_KEY) {
      logger.error('POSTMARK_API_KEY is not set but EMAIL_PROVIDER=postmark');
      return { success: false, error: 'Email provider not configured' };
    }

    try {
      const res = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Postmark-Server-Token': env.POSTMARK_API_KEY,
        },
        body: JSON.stringify({
          From: `${env.EMAIL_FROM_NAME} <${env.EMAIL_FROM_ADDRESS}>`,
          To: message.to,
          Subject: message.subject,
          HtmlBody: message.html,
          TextBody: message.text,
          MessageStream: 'outbound',
        }),
      });

      if (!res.ok) {
        const body = await res.text();
        logger.error({ status: res.status, body }, 'Postmark send failed');
        return { success: false, error: `Postmark responded ${res.status}` };
      }

      const data = (await res.json()) as { MessageID: string };
      return { success: true, providerMessageId: data.MessageID };
    } catch (err) {
      logger.error({ err }, 'Postmark send threw');
      return { success: false, error: 'Email provider request failed' };
    }
  }
}

export function getEmailProvider(): EmailProvider {
  switch (env.EMAIL_PROVIDER) {
    case 'postmark':
      return new PostmarkEmailProvider();
    case 'console':
    default:
      return new ConsoleEmailProvider();
  }
}
