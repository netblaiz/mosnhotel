interface GuestPortalLinkContext {
  guestFirstName: string;
  propertyName: string;
  checkInDate: Date;
  checkOutDate: Date;
  roomTypeName: string;
  portalUrl: string;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function buildGuestPortalLinkEmail(ctx: GuestPortalLinkContext): { subject: string; html: string; text: string } {
  const subject = `You're confirmed at ${ctx.propertyName}`;
  const checkIn = formatDate(ctx.checkInDate);
  const checkOut = formatDate(ctx.checkOutDate);

  // Inline CSS throughout — most email clients strip <style> blocks or
  // ignore external stylesheets, so every rule has to live on the element.
  const html = `
<!doctype html>
<html>
  <body style="margin:0;padding:0;background-color:#14181C;font-family:Georgia,serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#14181C;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:420px;background-color:#F2EAD9;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:32px 28px 24px 28px;text-align:center;">
                <p style="margin:0 0 8px 0;font-family:'Courier New',monospace;font-size:11px;letter-spacing:0.05em;color:#8a8272;text-transform:uppercase;">${escapeHtml(ctx.propertyName)}</p>
                <h1 style="margin:0 0 12px 0;font-size:24px;color:#14181C;font-weight:600;">Welcome, ${escapeHtml(ctx.guestFirstName)}</h1>
                <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#4a463c;">
                  Your stay is confirmed. When you're ready to check in, tap below to get your digital room key — a one-time code just for you.
                </p>
                <a href="${ctx.portalUrl}" style="display:inline-block;background-color:#B8894F;color:#14181C;text-decoration:none;font-weight:600;font-size:14px;padding:12px 28px;border-radius:999px;">
                  View my stay
                </a>
              </td>
            </tr>
            <tr>
              <td style="border-top:1px dashed rgba(20,24,28,0.25);padding:20px 28px 28px 28px;">
                <table role="presentation" width="100%" style="font-size:13px;color:#4a463c;">
                  <tr>
                    <td style="padding:4px 0;">Check-in</td>
                    <td style="padding:4px 0;text-align:right;font-weight:600;">${checkIn}</td>
                  </tr>
                  <tr>
                    <td style="padding:4px 0;">Check-out</td>
                    <td style="padding:4px 0;text-align:right;font-weight:600;">${checkOut}</td>
                  </tr>
                  <tr>
                    <td style="padding:4px 0;">Room</td>
                    <td style="padding:4px 0;text-align:right;font-weight:600;">${escapeHtml(ctx.roomTypeName)}</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <p style="margin:20px 0 0 0;font-size:11px;color:#5a5a5a;max-width:420px;">
            This link is unique to your reservation — please don't forward it. If you didn't book this stay, you can ignore this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

  const text = [
    `Welcome, ${ctx.guestFirstName}!`,
    ``,
    `Your stay at ${ctx.propertyName} is confirmed.`,
    `Check-in: ${checkIn}`,
    `Check-out: ${checkOut}`,
    `Room: ${ctx.roomTypeName}`,
    ``,
    `Get your digital room key here: ${ctx.portalUrl}`,
    ``,
    `This link is unique to your reservation — please don't forward it.`,
  ].join('\n');

  return { subject, html, text };
}

/**
 * Transactional, not marketing — this confirms an operational detail of a
 * stay the guest already booked, not a promotion. Still includes a courtesy
 * opt-out line per common SMS carrier/compliance guidance; see
 * docs/COMPLIANCE.md for the transactional-vs-marketing distinction.
 */
export function buildGuestPortalLinkSms(ctx: GuestPortalLinkContext): string {
  return `${ctx.propertyName}: Your stay (${formatDate(ctx.checkInDate)}-${formatDate(ctx.checkOutDate)}) is confirmed. Get your digital room key: ${ctx.portalUrl} Reply STOP to opt out.`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
