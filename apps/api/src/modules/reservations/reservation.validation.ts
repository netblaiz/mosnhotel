import { z } from 'zod';

export const createReservationSchema = z.object({
  body: z
    .object({
      propertyId: z.string().uuid(),
      roomTypeId: z.string().uuid(),
      guestIds: z.array(z.string().uuid()).min(1),
      primaryGuestId: z.string().uuid(),
      checkInDate: z.string().datetime(),
      checkOutDate: z.string().datetime(),
      rateAmount: z.number().positive(),
      currency: z.string().length(3).default('USD'),
      adults: z.number().int().min(1).default(1),
      children: z.number().int().min(0).default(0),
      source: z.enum(['DIRECT', 'OTA', 'GROUP', 'WALK_IN']).default('DIRECT'),
    })
    .strict()
    .refine((d) => d.guestIds.includes(d.primaryGuestId), {
      message: 'primaryGuestId must be one of guestIds',
      path: ['primaryGuestId'],
    })
    .refine((d) => new Date(d.checkOutDate) > new Date(d.checkInDate), {
      message: 'checkOutDate must be after checkInDate',
      path: ['checkOutDate'],
    }),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

// A group booking bundles N individual room reservations under one umbrella
// (e.g. a wedding party, a corporate retreat) with a designated lead guest
// for billing/coordination purposes. Each room still gets its own guest(s)
// and its own QR check-in flow.
export const createGroupBookingSchema = z.object({
  body: z
    .object({
      propertyId: z.string().uuid(),
      groupName: z.string().min(1).max(200),
      leadGuestId: z.string().uuid().optional(),
      notes: z.string().max(2000).optional(),
      rooms: z
        .array(
          z.object({
            roomTypeId: z.string().uuid(),
            guestIds: z.array(z.string().uuid()).min(1),
            primaryGuestId: z.string().uuid(),
            checkInDate: z.string().datetime(),
            checkOutDate: z.string().datetime(),
            rateAmount: z.number().positive(),
            currency: z.string().length(3).default('USD'),
            adults: z.number().int().min(1).default(1),
            children: z.number().int().min(0).default(0),
          }),
        )
        .min(2, 'Group bookings must include at least 2 rooms — use a regular reservation otherwise'),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const getReservationSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({ reservationId: z.string().uuid() }),
});

export const listReservationsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      status: z.enum(['PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW']).optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().positive().max(100).default(25),
    })
    .strict(),
});
