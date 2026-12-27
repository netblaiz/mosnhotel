import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes';
import { guestRouter } from '../modules/guests/guest.routes';
import { reservationRouter } from '../modules/reservations/reservation.routes';
import { qrRouter } from '../modules/qr/qr.routes';
import { checkinRouter } from '../modules/checkin-checkout/checkin.routes';
import { accessLogRouter } from '../modules/access-control/accessLog.routes';
import { guestPortalRouter } from '../modules/guest-portal/guestPortal.routes';
import { crmRouter } from '../modules/crm/crm.routes';
import { propertyRouter } from '../modules/properties/property.routes';
import { tenantSettingsRouter } from '../modules/tenant-settings/tenantSettings.routes';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes';
import { paymentRouter } from '../modules/payments/payment.routes';
import { expenseRouter } from '../modules/expenses/expense.routes';
import { maintenanceRouter } from '../modules/maintenance/maintenance.routes';

export const v1Router = Router();

v1Router.use('/auth', authRouter);
v1Router.use('/guests', guestRouter);
v1Router.use('/reservations', reservationRouter);
v1Router.use('/qr', qrRouter);
v1Router.use('/checkin-checkout', checkinRouter);
v1Router.use('/access-logs', accessLogRouter);
v1Router.use('/guest-portal', guestPortalRouter);
v1Router.use('/crm', crmRouter);
v1Router.use('/properties', propertyRouter);
v1Router.use('/admin', tenantSettingsRouter);
v1Router.use('/dashboard', dashboardRouter);
v1Router.use('/payments', paymentRouter);
v1Router.use('/expenses', expenseRouter);
v1Router.use('/maintenance', maintenanceRouter);

// ----------------------------------------------------------------------------
// Extension points for optional modules not yet implemented in this
// milestone. Each would be mounted here behind requireModule(<ModuleKey>):
//
//   v1Router.use('/pos', requireAuth, requireModule('POS'), posRouter);
//   v1Router.use('/channel-manager', requireAuth, requireModule('CHANNEL_MANAGER'), channelManagerRouter);
//   v1Router.use('/crm', requireAuth, requireModule('CRM'), crmRouter);
//   v1Router.use('/concierge', requireAuth, requireModule('CONCIERGE'), concierge Router);
//   v1Router.use('/revenue', requireAuth, requireModule('REVENUE_MANAGEMENT'), revenueRouter);
//   v1Router.use('/reviews', requireAuth, requireModule('REVIEW_MANAGEMENT'), reviewRouter);
//   v1Router.use('/analytics', requireAuth, requireModule('ANALYTICS'), analyticsRouter);
// ----------------------------------------------------------------------------