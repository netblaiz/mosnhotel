import Constants from 'expo-constants';

const API_BASE_URL: string = Constants.expoConfig?.extra?.apiBaseUrl ?? 'http://localhost:4000/api/v1';

export interface StayInfo {
  reservationId: string;
  status: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'NO_SHOW';
  guestFirstName: string;
  guestLastName: string;
  propertyName: string;
  propertyCity: string | null;
  roomTypeName: string;
  groupName: string | null;
  checkInDate: string;
  checkOutDate: string;
  actualCheckInAt: string | null;
  actualCheckOutAt: string | null;
}

interface QrResponse {
  qrImage: string;
  expiresAt: string;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = body?.error?.message ?? 'Something went wrong. Please try again.';
    throw new ApiClientError(message, res.status);
  }
  return body as T;
}

export async function fetchMyStay(token: string): Promise<StayInfo> {
  const res = await fetch(`${API_BASE_URL}/guest-portal/stay?token=${encodeURIComponent(token)}`);
  return handleResponse<StayInfo>(res);
}

export async function requestQr(token: string, purpose: 'CHECK_IN' | 'SECURITY_EXIT'): Promise<QrResponse> {
  const res = await fetch(`${API_BASE_URL}/guest-portal/qr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, purpose }),
  });
  return handleResponse<QrResponse>(res);
}