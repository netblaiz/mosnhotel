import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

// The full permission catalog for the platform. New permissions for optional
// modules (POS, CRM, etc.) get added here as those modules are built.
const PERMISSIONS: { key: string; description: string }[] = [
  { key: 'reservation:create', description: 'Create reservations' },
  { key: 'reservation:read', description: 'View reservations' },
  { key: 'reservation:checkin', description: 'Check in a reservation via QR' },
  { key: 'reservation:checkout', description: 'Check out a reservation via QR' },
  { key: 'guest:create', description: 'Create guest profiles' },
  { key: 'guest:read_pii', description: 'View decrypted guest PII (ID docs, DOB)' },
  { key: 'qr:issue', description: 'Issue guest QR codes' },
  { key: 'qr:verify', description: 'Verify/scan QR codes at checkpoints' },
  { key: 'qr:revoke', description: 'Manually revoke a QR token' },
  { key: 'access_log:read', description: 'View access control / checkpoint logs' },
  { key: 'tenant:manage_modules', description: 'Enable/disable optional platform modules' },
  { key: 'staff:manage', description: 'Manage staff users and role assignments' },
  { key: 'property:manage', description: 'Manage properties, room types, and rooms' },
  { key: 'crm:read', description: 'View guest CRM profiles, notes, tags, and preferences' },
  { key: 'crm:write', description: 'Add guest notes, tags, and preferences' },
  { key: 'guest:read', description: 'List and view basic (non-PII) guest records' },
  { key: 'checkpoint:confirm_exit', description: 'Confirm a guest’s departure at a security checkpoint' },
  { key: 'dashboard:read', description: 'View the analytics dashboard (revenue, occupancy, collection)' },
  { key: 'payment:read', description: 'View guest payments' },
  { key: 'payment:write', description: 'Record, settle and void guest payments' },
  { key: 'expense:read', description: 'View operating expenses' },
  { key: 'expense:write', description: 'Record and delete operating expenses' },
  { key: 'maintenance:read', description: 'View maintenance requests' },
  { key: 'maintenance:write', description: 'Report and update maintenance requests' },
  { key: 'property:read', description: 'View properties and room types' },
];

// Default system roles. Cloned per-tenant on tenant creation in a later
// iteration; for now these seed a single demo tenant end-to-end.
const ROLE_PERMISSIONS: Record<string, string[]> = {
  OWNER: PERMISSIONS.map((p) => p.key), // full access
  MANAGER: [
    'reservation:create',
    'reservation:read',
    'reservation:checkin',
    'reservation:checkout',
    'guest:create',
    'guest:read_pii',
    'qr:issue',
    'qr:verify',
    'qr:revoke',
    'access_log:read',
    'property:manage',
    'property:read',
    'crm:read',
    'crm:write',
    'guest:read',
    'checkpoint:confirm_exit',
    'dashboard:read',
    'payment:read',
    'payment:write',
    'expense:read',
    'expense:write',
    'maintenance:read',
    'maintenance:write',
  ],
  FRONT_DESK: [
    'reservation:create',
    'reservation:read',
    'reservation:checkin',
    'reservation:checkout',
    'guest:create',
    'guest:read_pii',
    'qr:issue',
    'qr:verify',
    'crm:read',
    'crm:write',
    'guest:read',
    'property:read',
    'payment:read',
    'payment:write',
    'maintenance:read',
    'maintenance:write',
  ],
  SECURITY: ['qr:verify', 'access_log:read', 'checkpoint:confirm_exit', 'property:read'],
  HOUSEKEEPING: ['reservation:read', 'property:read', 'maintenance:read', 'maintenance:write'],
};

async function main() {
  console.log('Seeding permissions...');
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: { description: perm.description },
      create: perm,
    });
  }

  console.log('Seeding demo tenant...');
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo-hotel' },
    update: {},
    create: { name: 'Demo Hotel Group', slug: 'demo-hotel', status: 'ACTIVE', plan: 'growth' },
  });

  // Core module (PMS incl. QR check-in/out) is always on — everything else
  // is opt-in. Enable a couple for the demo tenant. Note SMS notifications
  // stay OFF by default even here — it's billed per message, so it should be
  // a deliberate choice, not a default (email is effectively free, so it's on).
  for (const moduleKey of [
    'GROUP_BOOKING',
    'ACCESS_CONTROL_HARDWARE',
    'GUEST_NOTIFICATIONS_EMAIL',
    'CRM',
    'ANALYTICS',
    'MAINTENANCE',
  ] as const) {
    await prisma.tenantModule.upsert({
      where: { tenantId_moduleKey: { tenantId: tenant.id, moduleKey } },
      update: { enabled: true, enabledAt: new Date() },
      create: { tenantId: tenant.id, moduleKey, enabled: true, enabledAt: new Date() },
    });
  }

  console.log('Seeding roles...');
  const roleRecords: Record<string, string> = {};
  for (const [roleName, permKeys] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: roleName } },
      update: {},
      create: { tenantId: tenant.id, name: roleName, isSystem: true },
    });
    roleRecords[roleName] = role.id;

    const perms = await prisma.permission.findMany({ where: { key: { in: permKeys } } });
    for (const perm of perms) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
        update: {},
        create: { roleId: role.id, permissionId: perm.id },
      });
    }
  }

  console.log('Seeding demo property...');
  const property = await prisma.property.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      tenantId: tenant.id,
      name: 'Demo Hotel — Downtown',
      timezone: 'UTC',
      city: 'Lagos',
      country: 'NG',
    },
  });

  await prisma.roomType.upsert({
    where: { id: '00000000-0000-0000-0000-000000000010' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000010',
      tenantId: tenant.id,
      propertyId: property.id,
      name: 'Standard Double',
      basePrice: 120.0,
      currency: 'USD',
      capacity: 2,
    },
  });

  console.log('Seeding demo owner user (email: owner@demo-hotel.test / password: DemoPassw0rd!23)...');
  const passwordHash = await argon2.hash('DemoPassw0rd!23', { type: argon2.argon2id });
  await prisma.staffUser.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'owner@demo-hotel.test' } },
    update: {},
    create: {
      tenantId: tenant.id,
      propertyId: property.id,
      email: 'owner@demo-hotel.test',
      passwordHash,
      roleId: roleRecords.OWNER,
      status: 'ACTIVE',
    },
  });

  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });