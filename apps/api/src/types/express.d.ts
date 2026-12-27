import 'express';

export interface AuthContext {
  userId: string;
  tenantId: string;
  propertyId: string | null;
  roleId: string;
  permissions: string[];
}

export interface GuestPortalAuthContext {
  tenantId: string;
  reservationId: string;
  guestId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      guestPortalAuth?: GuestPortalAuthContext;
      requestId?: string;
    }
  }
}