const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export class ApiClientError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

// In-memory access token — never persisted to localStorage/sessionStorage,
// so a leaked token can't be read back out of browser storage by, say, a
// malicious script. It's lost on a hard refresh, at which point we fall
// back to the httpOnly refresh-token cookie (see refreshAccessToken below)
// to get a new one transparently.
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  skipAuthRetry?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await fetch(buildUrl(path, options.query), {
    method: options.method ?? 'GET',
    credentials: 'include', // send the httpOnly refresh-token cookie
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  // Access token expired mid-session — try exactly once to refresh and
  // replay the original request, rather than bouncing the user to login.
  if (res.status === 401 && !options.skipAuthRetry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return request<T>(path, { ...options, skipAuthRetry: true });
    }
  }

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiClientError(body?.error?.message ?? 'Request failed', res.status, body?.error?.code);
  }

  return body as T;
}

// Refresh tokens rotate: each one works exactly once, and presenting an
// already-used one is treated by the server as theft and ends every session
// for that user. So concurrent refreshes (several requests all getting a 401
// at once, or React dev mode running an effect twice) must share ONE
// in-flight call rather than each firing their own.
let refreshInFlight: Promise<boolean> | null = null;

export function refreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = doRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function doRefresh(): Promise<boolean> {
  try {
    const res = await fetch(buildUrl('/auth/refresh'), { method: 'POST', credentials: 'include' });
    if (!res.ok) return false;
    const data = (await res.json()) as { accessToken: string };
    setAccessToken(data.accessToken);
    return true;
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------
// Auth
// ----------------------------------------------------------------------------

export interface LoginResult {
  accessToken: string;
  user: { id: string; email: string; role: string; tenantId: string };
}

export function login(tenantSlug: string, email: string, password: string) {
  return request<LoginResult>('/auth/login', { method: 'POST', body: { tenantSlug, email, password } });
}

export function logout() {
  return request<void>('/auth/logout', { method: 'POST' });
}

export interface Me {
  id: string;
  email: string;
  role: string;
  tenantId: string;
  propertyId: string | null;
  permissions: string[];
  /** Optional modules this hotel has switched on. */
  modules: string[];
}

export function me() {
  return request<Me>('/auth/me');
}

// ----------------------------------------------------------------------------
// Properties
// ----------------------------------------------------------------------------

export interface Property {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  timezone?: string;
  _count?: { rooms: number; roomTypes: number };
}

export interface RoomType {
  id: string;
  name: string;
  basePrice: string;
  currency: string;
  capacity: number;
  _count?: { rooms: number };
}

export type RoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | 'OUT_OF_ORDER' | 'DIRTY';

export interface Room {
  id: string;
  roomNumber: string;
  floor: string | null;
  status: RoomStatus;
  roomTypeId: string;
  roomType: { name: string };
}

export const properties = {
  list: () => request<Property[]>('/properties'),
  create: (input: { name: string; city?: string; country?: string; address?: string; timezone?: string }) =>
    request<Property>('/properties', { method: 'POST', body: input }),
  roomTypes: (propertyId: string) => request<RoomType[]>(`/properties/${propertyId}/room-types`),
  createRoomType: (
    propertyId: string,
    input: { name: string; basePrice: number; currency?: string; capacity?: number; description?: string },
  ) => request<RoomType>(`/properties/${propertyId}/room-types`, { method: 'POST', body: input }),
  rooms: (propertyId: string, status?: RoomStatus) =>
    request<Room[]>(`/properties/${propertyId}/rooms`, { query: { status } }),
  createRoom: (propertyId: string, input: { roomTypeId: string; roomNumber: string; floor?: string }) =>
    request<Room>(`/properties/${propertyId}/rooms`, { method: 'POST', body: input }),
  createRooms: (propertyId: string, input: { roomTypeId: string; from: number; to: number; prefix?: string; floor?: string }) =>
    request<{ requested: number; created: number; skipped: number }>(`/properties/${propertyId}/rooms/bulk`, {
      method: 'POST',
      body: input,
    }),
  setRoomStatus: (propertyId: string, roomId: string, status: RoomStatus) =>
    request<Room>(`/properties/${propertyId}/rooms/${roomId}`, { method: 'PATCH', body: { status } }),
};

// ----------------------------------------------------------------------------
// Guests
// ----------------------------------------------------------------------------

export interface GuestSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
}

export interface CreateGuestInput {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  nationality?: string;
  dateOfBirth?: string;
  idDocumentType?: 'passport' | 'national_id' | 'drivers_license';
  idDocumentNumber?: string;
  consentGiven: boolean;
  marketingOptIn?: boolean;
}

export const guests = {
  list: (search?: string) => request<GuestSummary[]>('/guests', { query: { search } }),
  get: (guestId: string) => request<GuestSummary>(`/guests/${guestId}`),
  create: (input: CreateGuestInput) => request<GuestSummary>('/guests', { method: 'POST', body: input }),
};

// ----------------------------------------------------------------------------
// Reservations
// ----------------------------------------------------------------------------

export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'NO_SHOW';

export interface Reservation {
  id: string;
  status: ReservationStatus;
  checkInDate: string;
  checkOutDate: string;
  rateAmount: string;
  currency: string;
  adults: number;
  children: number;
  propertyId: string;
  roomTypeId: string;
  groupBookingId: string | null;
  guests: { guestId: string; isPrimary: boolean; guest: { id: string; firstName: string; lastName: string } }[];
}

export interface CreateReservationInput {
  propertyId: string;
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

export interface CreateReservationResult extends Reservation {
  guestPortalLinks: { guestId: string; url: string }[];
  notifications: { guestId: string; emailSent: boolean; smsSent: boolean }[];
}

export const reservations = {
  list: (filters: { propertyId?: string; status?: ReservationStatus; page?: number; pageSize?: number }) =>
    request<{ items: Reservation[]; total: number; page: number; pageSize: number }>('/reservations', { query: filters }),
  get: (reservationId: string) => request<Reservation>(`/reservations/${reservationId}`),
  create: (input: CreateReservationInput) =>
    request<CreateReservationResult>('/reservations', { method: 'POST', body: input }),
};

// ----------------------------------------------------------------------------
// QR + check-in/checkout
// ----------------------------------------------------------------------------

export interface CheckInResult {
  reservation: Reservation;
  guest: {
    id: string;
    firstName: string;
    lastName: string;
    nationality: string | null;
    idDocumentType: string | null;
    idDocumentNumber: string | null;
    dateOfBirth: string | null;
  };
}

export interface CheckOutResult {
  confirmed: boolean;
  message: string;
  reservation: Reservation | null;
  securityExitQr?: { qrTokenId: string; qrImage: string; expiresAt: string };
}

export const checkinCheckout = {
  checkIn: (propertyId: string, scannedValue: string) =>
    request<CheckInResult>('/checkin-checkout/check-in', { method: 'POST', body: { propertyId, scannedValue } }),
  checkOut: (propertyId: string, scannedValue: string, checkpointType: 'FRONT_DESK' | 'SECURITY_EXIT' = 'FRONT_DESK') =>
    request<CheckOutResult>('/checkin-checkout/check-out', {
      method: 'POST',
      body: { propertyId, scannedValue, checkpointType },
    }),
};

export const qr = {
  issue: (reservationId: string, guestId: string, purpose: 'CHECK_IN' | 'CHECK_OUT' | 'ROOM_ACCESS' | 'SECURITY_EXIT') =>
    request<{ qrTokenId: string; qrImage: string; qrValue: string; expiresAt: string }>('/qr/issue', {
      method: 'POST',
      body: { reservationId, guestId, purpose },
    }),
};

// ----------------------------------------------------------------------------
// Access logs
// ----------------------------------------------------------------------------

export interface AccessLogEntry {
  id: string;
  checkpointType: string;
  result: string;
  scannedAt: string;
  deviceId: string | null;
  guest: { id: string; firstName: string; lastName: string } | null;
  scannedByStaff: { id: string; email: string } | null;
}

export const accessLogs = {
  list: (filters: { propertyId?: string; checkpointType?: string; result?: string; page?: number; pageSize?: number }) =>
    request<{ items: AccessLogEntry[]; total: number }>('/access-logs', { query: filters }),
};

// ----------------------------------------------------------------------------
// CRM
// ----------------------------------------------------------------------------

export interface GuestProfile {
  guest: { id: string; firstName: string; lastName: string; email: string | null; phone: string | null; nationality: string | null };
  stats: { totalStays: number; totalReservations: number; lifetimeValue: number; lastStayCheckedOutAt: string | null };
  stayHistory: {
    reservationId: string;
    status: ReservationStatus;
    propertyName: string;
    roomTypeName: string;
    checkInDate: string;
    checkOutDate: string;
    rateAmount: string;
    currency: string;
  }[];
  notes: { id: string; category: string; body: string; authorEmail: string | null; createdAt: string }[];
  tags: { id: string; name: string; color: string | null }[];
  preferences: { key: string; value: string; updatedAt: string }[];
}

export const crm = {
  getProfile: (guestId: string) => request<GuestProfile>(`/crm/guests/${guestId}/profile`),
  addNote: (guestId: string, category: string, body: string) =>
    request(`/crm/guests/${guestId}/notes`, { method: 'POST', body: { category, body } }),
  addTag: (guestId: string, tagName: string, color?: string) =>
    request(`/crm/guests/${guestId}/tags`, { method: 'POST', body: { tagName, color } }),
  removeTag: (guestId: string, tagId: string) => request(`/crm/guests/${guestId}/tags/${tagId}`, { method: 'DELETE' }),
  upsertPreference: (guestId: string, key: string, value: string) =>
    request(`/crm/guests/${guestId}/preferences`, { method: 'PUT', body: { key, value } }),
};

// ----------------------------------------------------------------------------
// Tenant module settings
// ----------------------------------------------------------------------------

export type ModuleKey =
  | 'POS'
  | 'CHANNEL_MANAGER'
  | 'CRM'
  | 'CONCIERGE'
  | 'REVENUE_MANAGEMENT'
  | 'REVIEW_MANAGEMENT'
  | 'ACCESS_CONTROL_HARDWARE'
  | 'ANALYTICS'
  | 'GROUP_BOOKING'
  | 'GUEST_NOTIFICATIONS_EMAIL'
  | 'GUEST_NOTIFICATIONS_SMS'
  | 'PAYMENTS'
  | 'EXPENSES'
  | 'MAINTENANCE';

export interface TenantModuleStatus {
  moduleKey: ModuleKey;
  enabled: boolean;
  enabledAt: string | null;
  disabledAt: string | null;
}

export const tenantSettings = {
  listModules: () => request<TenantModuleStatus[]>('/admin/modules'),
  setModuleEnabled: (moduleKey: ModuleKey, enabled: boolean) =>
    request<TenantModuleStatus>(`/admin/modules/${moduleKey}`, { method: 'PATCH', body: { enabled } }),
};

// ----------------------------------------------------------------------------
// Dashboard (Analytics module)
// ----------------------------------------------------------------------------

export interface DashboardSummary {
  range: { from: string; to: string; asOf: string };
  currency: string;
  kpis: {
    properties: { total: number; locations: number; addedInRange: number };
    rooms: { total: number; occupied: number };
    revenue: { amount: number; previous: number; changePct: number | null };
  };
  occupancy: { total: number; occupied: number; available: number; maintenance: number; pct: number };
  collection: null | { collected: number; pending: number; overdue: number; rate: number | null; series: number[] };
  maintenance: null | {
    open: number;
    inProgress: number;
    completed: number;
    urgent: number;
    recent: {
      id: string;
      reference: string;
      title: string;
      propertyName: string;
      roomNumber: string | null;
      priority: MaintenancePriority;
      status: MaintenanceStatus;
    }[];
  };
}

export type PerformanceRange = '6M' | '12M' | 'YTD';

export interface DashboardPerformance {
  currency: string;
  expensesEnabled: boolean;
  months: {
    month: string;
    label: string;
    revenue: number;
    expenses: number | null;
    net: number | null;
    nightsSold: number;
    availableNights: number;
    occupancyPct: number;
    partial: boolean;
  }[];
  current: {
    month: string;
    label: string;
    partial: boolean;
    revenue: number;
    adr: number | null;
    revpar: number | null;
    noiMargin: number | null;
  };
}

export const dashboard = {
  summary: (f: { propertyId?: string; from?: string; to?: string }) => request<DashboardSummary>('/dashboard/summary', { query: f }),
  performance: (f: { propertyId?: string; range: PerformanceRange }) =>
    request<DashboardPerformance>('/dashboard/performance', { query: f }),
};

// ----------------------------------------------------------------------------
// Payments (module)
// ----------------------------------------------------------------------------

export type PaymentMethod = 'CARD' | 'CASH' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentStatusFilter = 'PENDING' | 'OVERDUE' | 'PAID' | 'VOID';

export interface PaymentItem {
  id: string;
  reservationId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: 'PENDING' | 'PAID' | 'VOID';
  overdue: boolean;
  dueDate: string;
  paidAt: string | null;
  reference: string | null;
  note: string | null;
  guestName: string | null;
  checkInDate: string;
  checkOutDate: string;
}

export const payments = {
  list: (f: { propertyId?: string; status?: PaymentStatusFilter; from?: string; to?: string; page?: number; pageSize?: number }) =>
    request<{ items: PaymentItem[]; total: number; page: number; pageSize: number; totals: { collected: number; pending: number; overdue: number } }>(
      '/payments',
      { query: f },
    ),
  create: (input: {
    reservationId: string;
    amount: number;
    method?: PaymentMethod;
    dueDate: string;
    markPaid?: boolean;
    reference?: string;
    note?: string;
  }) => request('/payments', { method: 'POST', body: input }),
  markPaid: (paymentId: string, input: { method?: PaymentMethod; reference?: string } = {}) =>
    request(`/payments/${paymentId}/mark-paid`, { method: 'POST', body: input }),
  void: (paymentId: string) => request(`/payments/${paymentId}/void`, { method: 'POST' }),
};

// ----------------------------------------------------------------------------
// Expenses (module)
// ----------------------------------------------------------------------------

export type ExpenseCategory = 'PAYROLL' | 'UTILITIES' | 'SUPPLIES' | 'MAINTENANCE' | 'MARKETING' | 'OTHER';

export interface ExpenseItem {
  id: string;
  propertyId: string;
  propertyName: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: string;
  incurredAt: string;
  vendor: string | null;
}

export const expenses = {
  list: (f: { propertyId?: string; category?: ExpenseCategory; from?: string; to?: string; page?: number; pageSize?: number }) =>
    request<{
      items: ExpenseItem[];
      total: number;
      page: number;
      pageSize: number;
      totalAmount: number;
      byCategory: { category: ExpenseCategory; amount: number }[];
    }>('/expenses', { query: f }),
  create: (input: {
    propertyId: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    currency?: string;
    incurredAt: string;
    vendor?: string;
  }) => request('/expenses', { method: 'POST', body: input }),
  remove: (expenseId: string) => request<void>(`/expenses/${expenseId}`, { method: 'DELETE' }),
};

// ----------------------------------------------------------------------------
// Maintenance (module)
// ----------------------------------------------------------------------------

export type MaintenancePriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type MaintenanceStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface MaintenanceItem {
  id: string;
  reference: string;
  title: string;
  description: string | null;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  assignedTo: string | null;
  propertyId: string;
  propertyName: string;
  roomId: string | null;
  roomNumber: string | null;
  createdAt: string;
  completedAt: string | null;
}

export const maintenance = {
  list: (f: { propertyId?: string; status?: MaintenanceStatus | 'active'; priority?: MaintenancePriority; page?: number; pageSize?: number }) =>
    request<{ items: MaintenanceItem[]; total: number; page: number; pageSize: number; counts: Record<MaintenanceStatus, number> }>(
      '/maintenance',
      { query: f },
    ),
  create: (input: { propertyId: string; roomId?: string; title: string; description?: string; priority?: MaintenancePriority }) =>
    request('/maintenance', { method: 'POST', body: input }),
  update: (requestId: string, patch: { status?: MaintenanceStatus; priority?: MaintenancePriority; assignedTo?: string | null }) =>
    request(`/maintenance/${requestId}`, { method: 'PATCH', body: patch }),
};

/** A message fit to show a person, whatever was thrown. */
export function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiClientError ? err.message : fallback;
}