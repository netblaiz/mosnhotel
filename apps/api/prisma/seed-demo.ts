/**
 * Fills the demo tenant with a realistic hotel so the dashboard has something
 * to show: two properties, 40 rooms, 70 guests, ~8 months of bookings and
 * stays, payments, expenses and maintenance requests.
 *
 *   npm run prisma:seed        (first — creates the demo tenant and users)
 *   npm run prisma:seed:demo
 *
 * Everything is generated relative to today, from a fixed random seed, so a
 * fresh run always looks sensible and gives the same shape of data. It refuses
 * to run if the demo tenant already has reservations, so it can never pile
 * duplicates on top of real data. All demo guests use @demo-seed.invalid
 * addresses, which cannot receive email.
 *
 * Inserts are batched with createMany: the database may be a long network
 * round trip away, and thousands of single inserts would take minutes.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  addUtcDays,
  addUtcMonths,
  revenueInRange,
  startOfUtcDay,
  startOfUtcMonth,
  stayNights,
} from '../src/modules/dashboard/dashboard.calc';

const prisma = new PrismaClient();
const HOUR = 3_600_000;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20260101);
const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const money = (n: number) => Math.round(n * 100) / 100;

async function insertInChunks<T>(rows: T[], size: number, insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

const P1 = '00000000-0000-0000-0000-000000000001';
const P2 = '00000000-0000-0000-0000-000000000002';
const RT = {
  p1Std: '00000000-0000-0000-0000-000000000010',
  p1Deluxe: '00000000-0000-0000-0000-000000000011',
  p2Std: '00000000-0000-0000-0000-000000000020',
  p2Suite: '00000000-0000-0000-0000-000000000021',
};
const BASE_PRICE: Record<string, number> = { [RT.p1Std]: 120, [RT.p1Deluxe]: 165, [RT.p2Std]: 110, [RT.p2Suite]: 240 };

type StayStatus = 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED';
interface Stay {
  id: string;
  propertyId: string;
  roomTypeId: string;
  roomId: string;
  checkIn: Date;
  checkOut: Date;
  status: StayStatus;
  rate: number;
  guestId: string;
}

async function main() {
  const tenant = await prisma.tenant.findUnique({ where: { slug: 'demo-hotel' } });
  if (!tenant) throw new Error('Demo tenant not found. Run `npm run prisma:seed` first.');
  const tenantId = tenant.id;

  const existing = await prisma.reservation.count({ where: { tenantId } });
  if (existing > 0) {
    console.log(`The demo tenant already has ${existing} reservations, so nothing was added.`);
    return;
  }

  const now = new Date();
  const today = startOfUtcDay(now);

  // ---- properties, room types, rooms -------------------------------------
  console.log('Creating properties, room types and rooms…');
  await prisma.property.upsert({
    where: { id: P1 },
    update: {},
    create: { id: P1, tenantId, name: 'Demo Hotel — Downtown', city: 'Lagos', country: 'NG', timezone: 'Africa/Lagos' },
  });
  await prisma.property.upsert({
    where: { id: P2 },
    update: {},
    create: { id: P2, tenantId, name: 'Demo Hotel — Marina', city: 'Abuja', country: 'NG', timezone: 'Africa/Lagos' },
  });

  const roomTypes = [
    { id: RT.p1Std, propertyId: P1, name: 'Standard Double', capacity: 2 },
    { id: RT.p1Deluxe, propertyId: P1, name: 'Deluxe King', capacity: 2 },
    { id: RT.p2Std, propertyId: P2, name: 'Standard Double', capacity: 2 },
    { id: RT.p2Suite, propertyId: P2, name: 'Executive Suite', capacity: 4 },
  ];
  for (const rt of roomTypes) {
    await prisma.roomType.upsert({
      where: { id: rt.id },
      update: {},
      create: { ...rt, tenantId, basePrice: BASE_PRICE[rt.id], currency: 'USD' },
    });
  }

  const roomSpecs = [
    ...range(101, 112).map((n) => ({ propertyId: P1, roomTypeId: RT.p1Std, roomNumber: String(n), floor: '1' })),
    ...range(201, 212).map((n) => ({ propertyId: P1, roomTypeId: RT.p1Deluxe, roomNumber: String(n), floor: '2' })),
    ...range(101, 110).map((n) => ({ propertyId: P2, roomTypeId: RT.p2Std, roomNumber: String(n), floor: '1' })),
    ...range(201, 206).map((n) => ({ propertyId: P2, roomTypeId: RT.p2Suite, roomNumber: String(n), floor: '2' })),
  ];
  await prisma.room.createMany({ data: roomSpecs.map((r) => ({ tenantId, ...r })), skipDuplicates: true });

  // Three rooms out of service, matching the in-progress maintenance requests below.
  await prisma.room.updateMany({ where: { tenantId, propertyId: P1, roomNumber: { in: ['108', '211'] } }, data: { status: 'MAINTENANCE' } });
  await prisma.room.updateMany({ where: { tenantId, propertyId: P2, roomNumber: '203' }, data: { status: 'MAINTENANCE' } });
  const rooms = await prisma.room.findMany({ where: { tenantId } });

  // ---- guests ------------------------------------------------------------
  console.log('Creating guests…');
  const FIRST = ['Ada', 'Chidi', 'Ngozi', 'Tunde', 'Amina', 'Emeka', 'Fatima', 'Seun', 'Ife', 'Bola', 'Kemi', 'Yusuf', 'Zainab', 'Obinna', 'Folake', 'Ibrahim', 'Chioma', 'Segun', 'Halima', 'Dayo'];
  const LAST = ['Okafor', 'Adeyemi', 'Bello', 'Nwosu', 'Ibrahim', 'Eze', 'Balogun', 'Okonkwo', 'Musa', 'Afolabi', 'Danjuma', 'Ogunleye', 'Abubakar', 'Onyeka', 'Salami'];
  const guests = Array.from({ length: 70 }, (_, i) => ({
    id: randomUUID(),
    tenantId,
    firstName: pick(FIRST),
    lastName: pick(LAST),
    email: `guest${i + 1}@demo-seed.invalid`,
    nationality: 'NG',
    consentGivenAt: now,
    dataRetentionUntil: addUtcDays(now, 730),
  }));
  await prisma.guest.createMany({ data: guests });

  // ---- stays: walk each room through time, leaving realistic gaps ---------
  console.log('Generating about eight months of stays…');
  const windowStart = addUtcDays(today, -240);
  const windowEnd = addUtcDays(today, 21);
  const stays: Stay[] = [];

  for (const room of rooms) {
    const outOfService = room.status !== 'AVAILABLE';
    let cursor = addUtcDays(windowStart, between(0, 4));
    while (cursor < windowEnd) {
      if (outOfService && cursor >= addUtcDays(today, -3)) break;

      const future = cursor > today;
      const chance = (0.62 + 0.1 * Math.sin(cursor.getUTCMonth() * 0.9)) * (future ? 0.55 : 1);
      if (rand() > chance) {
        cursor = addUtcDays(cursor, 1);
        continue;
      }

      const nights = pick([1, 1, 2, 2, 2, 3, 3, 4, 5]);
      const checkOutDay = addUtcDays(cursor, nights);
      const checkIn = new Date(cursor.getTime() + 14 * HOUR);
      const checkOut = new Date(checkOutDay.getTime() + 11 * HOUR);
      const weekend = [5, 6].includes(cursor.getUTCDay());

      let status: StayStatus;
      if (rand() < 0.03) status = 'CANCELLED';
      else if (checkOut <= now) status = 'CHECKED_OUT';
      else if (checkIn <= now) status = 'CHECKED_IN';
      else status = 'CONFIRMED';

      stays.push({
        id: randomUUID(),
        propertyId: room.propertyId,
        roomTypeId: room.roomTypeId,
        roomId: room.id,
        checkIn,
        checkOut,
        status,
        rate: Math.round(BASE_PRICE[room.roomTypeId] * (0.9 + rand() * 0.25) + (weekend ? 12 : 0)),
        guestId: pick(guests).id,
      });
      cursor = checkOutDay;
    }
  }

  await insertInChunks(
    stays.map(
      (s): Prisma.ReservationCreateManyInput => ({
        id: s.id,
        tenantId,
        propertyId: s.propertyId,
        roomTypeId: s.roomTypeId,
        roomId: s.roomId,
        checkInDate: s.checkIn,
        checkOutDate: s.checkOut,
        actualCheckInAt: s.status === 'CHECKED_IN' || s.status === 'CHECKED_OUT' ? s.checkIn : null,
        actualCheckOutAt: s.status === 'CHECKED_OUT' ? s.checkOut : null,
        status: s.status,
        source: pick(['DIRECT', 'OTA', 'OTA', 'WALK_IN'] as const),
        rateAmount: s.rate,
        currency: 'USD',
        adults: between(1, 2),
        children: 0,
      }),
    ),
    800,
    (data) => prisma.reservation.createMany({ data }),
  );
  await insertInChunks(
    stays.map((s) => ({ id: randomUUID(), reservationId: s.id, guestId: s.guestId, isPrimary: true })),
    800,
    (data) => prisma.reservationGuest.createMany({ data }),
  );

  // ---- payments ----------------------------------------------------------
  console.log('Recording payments…');
  const METHODS = ['CARD', 'CARD', 'CARD', 'CASH', 'BANK_TRANSFER'] as const;
  const payments: Prisma.PaymentCreateManyInput[] = [];
  let receipt = 1000;
  for (const s of stays) {
    if (s.status === 'CANCELLED') continue;
    const amount = s.rate * stayNights({ checkInDate: s.checkIn, checkOutDate: s.checkOut });
    const dueDate = new Date(addUtcDays(startOfUtcDay(s.checkOut), 1).getTime() - 1000);

    let status: 'PAID' | 'PENDING' = 'PENDING';
    let paidAt: Date | null = null;
    if (s.status === 'CHECKED_OUT' && rand() < 0.94) {
      status = 'PAID';
      paidAt = new Date(Math.min(s.checkOut.getTime() + between(0, 36) * HOUR, now.getTime()));
    } else if (s.status === 'CHECKED_IN' && rand() < 0.25) {
      status = 'PAID';
      paidAt = s.checkIn;
    }

    payments.push({
      id: randomUUID(),
      tenantId,
      propertyId: s.propertyId,
      reservationId: s.id,
      amount,
      currency: 'USD',
      method: pick(METHODS),
      status,
      dueDate,
      paidAt,
      reference: status === 'PAID' ? `DEMO-${receipt++}` : null,
    });
  }
  await insertInChunks(payments, 800, (data) => prisma.payment.createMany({ data }));

  // ---- expenses: sized against each month's revenue --------------------------
  console.log('Recording expenses…');
  const SPLIT = [
    ['PAYROLL', 0.42, ['Staff payroll', 'Overtime and allowances']],
    ['UTILITIES', 0.14, ['Electricity and diesel', 'Water and waste']],
    ['SUPPLIES', 0.12, ['Linen and toiletries', 'Cleaning supplies', 'Kitchen stock']],
    ['MAINTENANCE', 0.12, ['Plumbing and electrical repairs', 'Equipment servicing']],
    ['MARKETING', 0.08, ['Online listing fees', 'Social media campaign']],
    ['OTHER', 0.12, ['Insurance', 'Licences and security', 'Software subscriptions']],
  ] as const;
  const VENDORS = ['Bright Supplies Ltd', 'Metro Utilities', 'Prime Services', 'CleanCo', 'Apex Engineering'];
  const expenses: Prisma.ExpenseCreateManyInput[] = [];
  // Expenses are sized against revenue actually earned (nights stayed up to today).
  const stayed = stays.filter((s) => s.status === 'CHECKED_IN' || s.status === 'CHECKED_OUT');
  const liveStays = stays.filter((s) => s.status !== 'CANCELLED');
  const currentMonth = startOfUtcMonth(now);

  for (const propertyId of [P1, P2]) {
    for (let back = 7; back >= 0; back--) {
      const monthStart = addUtcMonths(currentMonth, -back);
      const monthEnd = addUtcMonths(monthStart, 1);
      const isCurrent = back === 0;
      const earnedEnd = new Date(Math.min(monthEnd.getTime(), addUtcDays(today, 1).getTime()));
      const monthRevenue = stayed
        .filter((s) => s.propertyId === propertyId)
        .reduce((t, s) => t + revenueInRange({ checkInDate: s.checkIn, checkOutDate: s.checkOut, rateAmount: s.rate }, monthStart, earnedEnd), 0);
      const target = monthRevenue * (0.5 + rand() * 0.1);
      const lastDay = isCurrent ? Math.max(0, Math.round((today.getTime() - monthStart.getTime()) / 86_400_000)) : 27;

      for (const [category, share, descriptions] of SPLIT) {
        const entries = between(1, 3);
        for (let i = 0; i < entries; i++) {
          expenses.push({
            id: randomUUID(),
            tenantId,
            propertyId,
            category,
            description: pick(descriptions),
            amount: money((target * share) / entries),
            currency: 'USD',
            incurredAt: addUtcDays(monthStart, between(0, lastDay)),
            vendor: category === 'PAYROLL' ? null : pick(VENDORS),
          });
        }
      }
    }
  }
  await insertInChunks(expenses, 800, (data) => prisma.expense.createMany({ data }));

  // ---- maintenance -------------------------------------------------------
  console.log('Logging maintenance requests…');
  const roomId = (propertyId: string, number: string) => rooms.find((r) => r.propertyId === propertyId && r.roomNumber === number)?.id ?? null;
  const freeRooms = (propertyId: string) => rooms.filter((r) => r.propertyId === propertyId && r.status === 'AVAILABLE');
  const ISSUES: [string, 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'][] = [
    ['Air conditioning not cooling', 'HIGH'],
    ['Water leakage under bathroom sink', 'MEDIUM'],
    ['TV remote and channels not working', 'LOW'],
    ['Lift stuck between floors intermittently', 'URGENT'],
    ['Door lock not engaging', 'URGENT'],
    ['No hot water on the second floor', 'HIGH'],
    ['Corridor light flickering', 'LOW'],
    ['Mini fridge making a loud noise', 'LOW'],
    ['Window latch broken', 'MEDIUM'],
    ['Shower drain blocked', 'MEDIUM'],
    ['Pool pump pressure low', 'HIGH'],
    ['Curtain rail coming away from wall', 'LOW'],
    ['Wi-Fi dead zone in the east wing', 'MEDIUM'],
    ['Toilet running constantly', 'MEDIUM'],
  ];
  const TECHS = ['In-house engineer', 'Apex Engineering', 'Metro Plumbing', 'Bright Electrical'];
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const requests: Prisma.MaintenanceRequestCreateManyInput[] = [];

  const add = (
    propertyId: string,
    room: string | null,
    [title, priority]: [string, 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'],
    status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED',
    ageDays: number,
  ) => {
    const createdAt = daysAgo(ageDays);
    requests.push({
      id: randomUUID(),
      tenantId,
      propertyId,
      roomId: room,
      title,
      priority,
      status,
      assignedTo: status === 'OPEN' ? null : pick(TECHS),
      createdAt,
      completedAt: status === 'COMPLETED' ? new Date(Math.min(createdAt.getTime() + between(1, 3) * 86_400_000, now.getTime())) : null,
    });
  };

  // The three rooms that are out of service have a request in progress.
  add(P1, roomId(P1, '108'), ISSUES[0], 'IN_PROGRESS', 2);
  add(P1, roomId(P1, '211'), ISSUES[5], 'IN_PROGRESS', 3);
  add(P2, roomId(P2, '203'), ISSUES[9], 'IN_PROGRESS', 1);
  for (let i = 0; i < 23; i++) {
    const propertyId = i % 2 === 0 ? P1 : P2;
    const issue = ISSUES[i % ISSUES.length];
    const room = i % 5 === 0 ? null : pick(freeRooms(propertyId)).id;
    const status = i < 8 ? 'OPEN' : i < 11 ? 'ASSIGNED' : i < 14 ? 'IN_PROGRESS' : 'COMPLETED';
    // In-progress work on a free room would normally take it out of service, so keep it on common areas.
    add(propertyId, status === 'IN_PROGRESS' ? null : room, issue, status, status === 'COMPLETED' ? between(3, 27) : between(0, 9));
  }
  await prisma.maintenanceRequest.createMany({ data: requests });

  const revenue = liveStays.reduce((t, s) => t + s.rate * stayNights({ checkInDate: s.checkIn, checkOutDate: s.checkOut }), 0);
  console.log('\nDone. Demo data created:');
  console.log(`  rooms ${rooms.length}, guests ${guests.length}, reservations ${stays.length}`);
  console.log(`  payments ${payments.length}, expenses ${expenses.length}, maintenance requests ${requests.length}`);
  console.log(`  total booked revenue ≈ $${Math.round(revenue).toLocaleString()}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());