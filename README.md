# Hospitality SaaS Platform

Multi-tenant hotel management platform — production-ready backend
foundation. Built around a signed, timestamped, single-use **QR guest
check-in/checkout** system, modular optional feature set (bill only for what
a property enables), and OWASP-aligned security throughout.

## Quick start (local development)

### 1. API

```bash
cd apps/api
cp .env.example .env
# generate real secrets:
openssl rand -hex 32   # JWT_ACCESS_SECRET
openssl rand -hex 32   # JWT_REFRESH_SECRET
openssl rand -hex 32   # QR_SIGNING_SECRET
openssl rand -hex 32   # FIELD_ENCRYPTION_KEY
openssl rand -hex 32   # GUEST_PORTAL_SECRET
# paste each into .env

cd ../..
docker compose up -d postgres redis mongo

cd apps/api
npm install
npm run prisma:migrate      # creates schema (adds two new module keys this round)
npm run prisma:seed         # demo tenant, roles, permissions, owner user
npm run dev                 # http://localhost:4000
```

By default `EMAIL_PROVIDER`/`SMS_PROVIDER` are set to `console` — booking
confirmations are logged to the API server's terminal instead of actually
sent, so you can see exactly what would go out without a paid Postmark/
Twilio account. Switch to real providers by setting `EMAIL_PROVIDER=postmark`
/ `SMS_PROVIDER=twilio` plus credentials in `.env` once you're ready to send
for real.

### 2. Guest-facing web app

```bash
cd apps/guest-web
cp .env.example .env        # points at http://localhost:4000/api/v1 by default
npm install
npm run dev                 # http://localhost:5173
```

Create a reservation via the API (see the Postman collection) — the
response includes a `guestPortalLinks` array with a ready-to-open URL like
`http://localhost:5173/stay?token=...`. Open that link to see the guest
experience: request a check-in QR, watch it flip to "checked in" once staff
scans it, then request an exit QR after checkout.

### 3. Staff console (admin web app)

```bash
cd apps/admin-web
cp .env.example .env
npm install
npm run dev                 # http://localhost:5174
```

Add `http://localhost:5174` to `CORS_ALLOWED_ORIGINS` in `apps/api/.env`, then
re-run `npx prisma db seed` in `apps/api` and sign in with the demo owner
account. See `apps/admin-web/README.md` for roles and the check-in screen.

### 4. Guest mobile app (React Native / Expo)

```bash
cd apps/guest-mobile
npm install
API_BASE_URL=http://<your-LAN-IP>:4000/api/v1 npx expo start
```

Scan the printed QR with Expo Go on your phone. See
`apps/guest-mobile/README.md` for the full walkthrough, including how to
test the guest flow without a real email/SMS provider and what's required
for production universal links.

Demo login (after seeding):
```
POST /api/v1/auth/login
{
  "tenantSlug": "demo-hotel",
  "email": "owner@demo-hotel.test",
  "password": "DemoPassw0rd!23"
}
```

**Change or delete this seeded account before any non-local deployment.**

## Project layout

```
hospitality-saas/
├── apps/
│   ├── api/                  # Node/Express/TypeScript backend
│   │   ├── src/
│   │   │   ├── config/           # env validation, logger, redis, prisma client
│   │   │   ├── middleware/       # security, auth, rbac, module-gating, rate limiting
│   │   │   ├── modules/          # auth, guests, reservations, qr, checkin-checkout,
│   │   │   │                     #   access-control, guest-portal, audit
│   │   │   ├── routes/           # v1 route registry
│   │   │   ├── utils/            # crypto, error types, async handler
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma     # full data model
│   │   │   └── seed.ts
│   │   └── Dockerfile
│   └── guest-web/            # React/Vite/Tailwind guest-facing web app
│       └── src/
│           ├── App.tsx           # state machine: pre-arrival / checked-in / checked-out
│           ├── api.ts            # guest-portal API client
│           └── components/       # TicketCard, QrPanel, StatusBadge
│   ├── admin-web/            # React/Vite/Tailwind staff console (reservations, guests, scanner, modules)
│   │   └── src/
│   │       ├── lib/              # API client (single-flight token refresh), auth + permissions
│   │       ├── components/       # permission-aware Layout, ProtectedRoute, ui primitives
│   │       └── pages/            # Dashboard, Reservations, Guests, CheckInOut, AccessLogs, Modules
│   └── guest-mobile/         # React Native (Expo) guest-facing app — same API, native shell
│       ├── App.tsx               # deep-link handling + same state machine as guest-web
│       └── src/
│           ├── api.ts            # guest-portal API client (RN fetch)
│           └── components/       # TicketCard, QrPanel, StatusBadge (RN versions)
├── docker-compose.yml
├── .github/workflows/ci.yml  # lint, typecheck, test, npm audit, Trivy scan
└── docs/
    ├── ARCHITECTURE.md            # stack rationale, three-identity auth model, roadmap
    ├── SECURITY.md                # OWASP Top 10 mapping + QR threat model
    └── COMPLIANCE.md              # PCI/GDPR/hospitality-registration notes
```

## What's included in this milestone

- Multi-tenant core: tenants, properties, room types, rooms
- **Module toggle system** — POS, Channel Manager, CRM, Concierge, Revenue
  Management, Review Management, Access Control hardware, Analytics, and
  Group Booking are all opt-in per tenant and billed accordingly; core PMS
  is always on
- Auth: Argon2id hashing, JWT + rotating refresh tokens with reuse
  detection, account lockout, RBAC via a proper role/permission model
- Guests: encrypted PII (ID document number, DOB) at rest, consent tracking,
  permission-gated + audit-logged PII reads
- Reservations, including full **group booking** support
- **QR system**: signed, timestamped, single-use tokens per purpose
  (check-in / checkout / room access / security exit), verified via
  signature + atomic Redis nonce claim + DB state check
- **Check-in/checkout orchestration**: scanning a check-in QR retrieves the
  guest's profile and flips the reservation state in one call; checkout
  auto-issues a security-exit QR for **checkout confirmation at physical
  security checkpoints**
- Access-control audit log + reporting endpoint
- OWASP-aligned security middleware stack (see `docs/SECURITY.md`)
- Docker (multi-stage, non-root) + docker-compose + GitHub Actions CI with
  dependency and container vulnerability scanning

See `docs/ARCHITECTURE.md` for the next set of modules to build and
`docs/COMPLIANCE.md` for what's implemented vs. still an operator
responsibility before a real-guest-data launch.

## Upgrading to the dashboard release

New tables and module keys need a migration, and the demo hotel needs the new permissions:

```bash
cd apps/api
npm install
npx prisma migrate dev --name add_dashboard_modules
npx prisma generate
npx prisma db seed
npm run prisma:seed:demo      # optional: realistic demo data for the dashboard
```

Then sign in again. See `apps/admin-web/README.md` for what the dashboard shows
and how each figure is calculated.