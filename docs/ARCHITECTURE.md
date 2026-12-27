# Architecture

## Stack

| Layer | Choice | Why |
|---|---|---|
| API | Node.js 20 + Express + TypeScript | Matches the target architecture diagram; TypeScript adds compile-time safety across a large multi-tenant domain model |
| Primary DB | PostgreSQL (via Prisma) | Strong relational integrity for tenants/reservations/RBAC/audit trail — correctness matters more than schema flexibility here |
| Flexible DB | MongoDB (connection scaffolded, not yet used) | Reserved for optional modules with less structured data (POS menu catalogs, CRM notes, review content) |
| Cache / rate-limit / nonce store | Redis | Sub-millisecond atomic operations — critical for the QR single-use guarantee, not just caching |
| Auth | JWT (access) + rotating hashed refresh tokens | Stateless access tokens for horizontal scaling; refresh rotation + reuse detection for session security |
| Container | Docker (multi-stage, non-root) | Production-ready image, minimal attack surface |
| CI | GitHub Actions | Lint, typecheck, test, `npm audit`, Trivy container scan |

## Multi-tenancy model

Every tenant-owned table carries a `tenantId` column. There is **no
database-level row-security policy configured in this milestone** (Postgres
RLS is a strong follow-up hardening step) — isolation is currently enforced
at the application layer:

1. `requireAuth` decodes the JWT and attaches `req.auth.tenantId`.
2. Every service function takes `tenantId` as an explicit parameter and
   includes it in the Prisma `where` clause — there is no code path that
   queries `Reservation`/`Guest`/etc. without a tenant filter.
3. `enforceTenantMatch` middleware is available as defense-in-depth for
   routes that also accept a tenant id from the client (e.g. a
   `:tenantId` route param), rejecting any mismatch against the token.

**Recommended follow-up hardening:** enable Postgres Row-Level Security with
a `current_setting('app.tenant_id')` policy per table, set via
`SET LOCAL app.tenant_id` at the start of each request's DB transaction, so
tenant isolation is enforced even if an application-layer bug omits a
`tenantId` filter.

## Module toggle system

Core PMS — properties, rooms, guests, reservations, QR check-in/out, access
control logging — is always available. Everything else is represented in
`TenantModule` and gated via `requireModule(ModuleKey)`:

```
POS | CHANNEL_MANAGER | CRM | CONCIERGE | REVENUE_MANAGEMENT |
REVIEW_MANAGEMENT | ACCESS_CONTROL_HARDWARE | ANALYTICS | GROUP_BOOKING |
GUEST_NOTIFICATIONS_EMAIL | GUEST_NOTIFICATIONS_SMS | PAYMENTS | EXPENSES | MAINTENANCE
```

This lets a hotel start on a lean plan and add modules (and their associated
cost) as they need them, without a schema migration — just a `TenantModule`
row flip. New modules are added by: (1) adding a `ModuleKey` enum value, (2)
building the module's routes/service, (3) mounting them in `routes/v1.ts`
behind `requireModule('X')`.

## Guest access model: three distinct identities

The system now has three separate authentication mechanisms, each scoped to
exactly what that identity should be able to do — deliberately not unified
into one auth system, since their trust levels are very different:

| Identity | Mechanism | Secret | Scope |
|---|---|---|---|
| Staff (front desk, security, managers) | JWT access + rotating refresh token | `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Full RBAC-permissioned access within their tenant |
| Guest, at a physical checkpoint | Signed, timestamped, single-use QR | `QR_SIGNING_SECRET` | One scan, one purpose, one reservation |
| Guest, in the web/mobile app | Long-lived-but-bounded magic-link token | `GUEST_PORTAL_SECRET` | Read their own stay + self-issue their own QR, nothing else |

The guest portal token (`modules/guest-portal`) is what lets a guest open a
link from their booking confirmation and see their stay without a
username/password. It is intentionally **not** the same secret as the QR
signing key or staff JWTs — a leak of one never compromises the others. A
portal token only ever grants read access to one reservation+guest pair and
the ability to request a QR *for that same reservation+guest*, gated by
reservation status (a guest can only request a `CHECK_IN` code before
they've checked in, and a `SECURITY_EXIT` code only after front-desk
checkout has already happened) — see `guestPortal.service.ts` for the exact
rules.

## Staff console (`apps/admin-web`)

A React web app for hotel staff, using the same API as everything else. Three
points worth knowing:

- **The UI follows permissions, but the API is the authority.** `GET /auth/me`
  returns the user's role and permission list; the console uses it to hide
  screens a role can't use. That's a convenience, not security: every route
  still enforces its own permission server-side.
- **Session handling.** The access token is held in memory only. A reload
  restores the session from the httpOnly refresh cookie. Because refresh
  tokens are single-use and re-presenting a used one revokes every session,
  the client shares a single in-flight refresh between concurrent requests.
- **The scanner is lazy-loaded.** The QR library is the heaviest dependency
  (about 340 kB), so it only downloads when the check-in screen is opened.

### Roles and what they can do

| Permission | Owner | Manager | Front desk | Security | Housekeeping |
|---|:-:|:-:|:-:|:-:|:-:|
| `reservation:create` / `:read` | yes | yes | yes | | read |
| `reservation:checkin` / `:checkout` | yes | yes | yes | | |
| `checkpoint:confirm_exit` | yes | yes | | yes | |
| `guest:read`, `guest:create`, `guest:read_pii` | yes | yes | yes | | |
| `crm:read` / `crm:write` | yes | yes | yes | | |
| `qr:issue` / `qr:verify` | yes | yes | yes | verify | |
| `access_log:read` | yes | yes | | yes | |
| `property:read` | yes | yes | yes | yes | yes |
| `property:manage` (add properties, room types, rooms) | yes | yes | | | |
| `dashboard:read` | yes | yes | | | |
| `payment:read` / `payment:write` | yes | yes | yes | | |
| `expense:read` / `expense:write` | yes | yes | | | |
| `maintenance:read` / `maintenance:write` | yes | yes | yes | | yes |
| `tenant:manage_modules` | yes | | | | |

`checkpoint:confirm_exit` exists because front-desk checkout and the
security-exit confirmation share one endpoint, and a guard must be able to
confirm a departure without being able to run a front-desk checkout (which
changes the reservation). The handler checks the specific permission for the
checkpoint type; the route only requires one of the two.

## Dashboard and analytics (`modules/dashboard`)

The Analytics module powers the console's dashboard through two endpoints:
`GET /dashboard/summary` (the KPI cards, occupancy, payment collection and
maintenance overview, for a property and date range) and
`GET /dashboard/performance` (the monthly series behind the revenue chart).

All the date and revenue rules live in `dashboard.calc.ts` as pure functions
with a unit-test suite, because they decide every number on screen:

- A stay occupies a room for **nights**: the calendar days from check-in up to,
  not including, check-out. A same-day stay is one night. `rateAmount` is the
  **nightly** rate, so a stay is worth rate × nights, prorated across whichever
  periods its nights fall in.
- **Revenue is earned to date**: nights actually stayed, up to today. Counting
  future confirmed nights would flatter profit for a month in progress, since
  costs only exist up to today. When a range runs past today, the previous
  period is cut to the same number of days so "this month so far" is compared
  with the same stretch of last month.
- Occupancy is a snapshot of one night, not a range average. A future night
  counts confirmed bookings (expected); a past night counts only guests who
  stayed.
- **Overdue** payments are derived (unpaid and past due), never stored.
- Sections for an optional module that is off come back `null`, so the console
  can say so rather than show a misleading zero.

`GET /auth/me` returns the optional modules the hotel has on, which is how the
console hides navigation for modules a hotel hasn't bought.

Maintenance and rooms are linked: moving a request to *in progress* takes its
room out of service (only a free room is touched), and finishing the last
in-progress request for a room puts it back. That is what the occupancy
gauge's "Maintenance" figure counts.

## CRM (`apps/api/src/modules/crm`)

An optional module (`ModuleKey.CRM`) layered on top of the core `Guest`
record — staff-authored notes, tenant-scoped tags for segmentation (VIP,
Corporate, Loyalty-Gold, etc.), structured key/value preferences (pillow
type, dietary needs, room floor), and an aggregated guest-profile endpoint
that composes all of it together with stay history and computed stats
(total stays, lifetime value, last stay date).

Two design choices worth knowing about:

- **Stay history and stats are computed on read, not denormalized.** The
  profile endpoint queries `Reservation` directly rather than maintaining a
  cached/duplicated summary — correct-by-construction at the cost of a few
  extra queries per profile view, which is the right tradeoff for a
  staff-facing detail screen (not a hot path).
- **Preferences are structured key/value pairs, not a JSON blob** — so
  "how many guests prefer feather-free pillows" stays a queryable question
  rather than requiring a full-table scan and JSON parsing.

The entire module is gated with `crmRouter.use(requireAuth,
requireModule('CRM'))` at the router level rather than per-route, so a
tenant without CRM enabled gets a clean, consistent 403 across every CRM
endpoint.

## Notifications (`apps/api/src/modules/notifications`)

Delivers the guest-portal magic link by email and/or SMS automatically when
a reservation is created — this is what makes the guest portal actually
reachable in the real world, rather than something staff has to copy/paste
manually.

- **Provider-agnostic by design**: `EmailProvider`/`SmsProvider` interfaces
  with a `console` implementation of each as the default — logs the message
  instead of sending it, so the whole flow (including the templates) is
  testable with zero paid accounts. Postmark (email) and Twilio (SMS) are
  the real implementations, dropped in by setting `EMAIL_PROVIDER=postmark`
  / `SMS_PROVIDER=twilio` plus credentials.
- **Two separate module toggles**, `GUEST_NOTIFICATIONS_EMAIL` and
  `GUEST_NOTIFICATIONS_SMS` — split deliberately, since SMS is billed per
  message and email effectively isn't; a tenant can turn email on for free
  and opt into SMS only if they want to pay for it.
- **Never blocks the booking**: if delivery fails (bad credentials, provider
  outage, guest has no email/phone on file), the reservation still succeeds
  — the failure is logged and audited, and `guestPortalLinks` is always
  present in the API response as a manual fallback for staff.
- Templates live in `notifications/templates/` — the email template inlines
  all CSS (most email clients strip `<style>` blocks), and the SMS copy is
  written as transactional (confirms a stay the guest already booked),
  which is a materially different compliance bar than marketing SMS — see
  `docs/COMPLIANCE.md`.

## Guest-facing web app (`apps/guest-web`)

A mobile-first React/Vite/Tailwind single page, deliberately minimal: it
reads a `?token=` from the URL, fetches the guest's stay, and renders one of
four states (pre-arrival / checked-in / checked-out / inactive), each with
at most one primary action. It polls the API every 20 seconds so it reflects
staff-side check-in/checkout without the guest needing to refresh.

Visually it's built around a boarding-pass/room-key metaphor (a perforated
"ticket stub" card) rather than a generic dashboard layout — see the design
tokens in `tailwind.config.js` for the full palette/type system. Run it with
`npm run dev` inside `apps/guest-web` (defaults to `http://localhost:5173`,
already included in the API's default `CORS_ALLOWED_ORIGINS`).

A React Native mobile app is the natural next step on top of the same
guest-portal API — nothing in the backend is web-specific.

## QR-based guest flow

```
Guest app                     Hotel API                       Front desk / Security
    |                             |                                    |
    |--- request check-in QR ---->|                                    |
    |<-- signed, timestamped,     |                                    |
    |    single-use QR image -----|                                    |
    |                             |                                    |
    |------------------- shows QR to staff scanner -------------------->|
    |                             |<--- POST /checkin-checkout/check-in-|
    |                             |   1. verify signature + expiry      |
    |                             |   2. atomic Redis nonce claim       |
    |                             |   3. check QrToken DB status        |
    |                             |   4. mark USED, log AccessLog       |
    |                             |   5. flip Reservation -> CHECKED_IN |
    |                             |   6. return decrypted guest profile |
    |                             |------------------------------------>|
                                                                  staff sees
                                                                  guest info,
                                                                  no manual
                                                                  lookup needed
```

At checkout, the same flow runs in reverse and **automatically issues a new
`SECURITY_EXIT`-purpose QR**, so the guest has a fresh, single-use code to
present at a physical security checkpoint on their way out — giving security
staff a clear granted/denied signal rather than relying on a room key or
visual check alone.

## Group bookings

A `GroupBooking` is a lightweight envelope (`groupName`, `leadGuestId`,
`totalRooms`, `status`) with N `Reservation` rows pointing back to it via
`groupBookingId`. Each reservation still goes through the normal
guest-assignment, QR-issuance, and check-in/checkout flow independently —
the group envelope's `status` (`PENDING` → `PARTIALLY_CHECKED_IN` →
`CHECKED_IN` → `CHECKED_OUT`) is derived automatically as individual
reservations check in/out (`syncGroupBookingStatus` in
`checkin.service.ts`), so front desk can see group progress at a glance
without manually tracking each room.

## What's built in this milestone vs. what's next

**Built:** multi-tenancy + module toggles, auth (JWT + refresh rotation +
lockout), RBAC, guest PII handling with encryption, reservations + group
booking, the full QR issue/verify/audit pipeline, check-in/checkout
orchestration, access-control logging and reporting, security middleware
stack, Docker + CI, a guest-portal magic-link auth layer, a mobile-first
guest-facing web app (`apps/guest-web`), automatic email/SMS delivery
of the guest portal link at booking confirmation, a React Native
(Expo) guest app (`apps/guest-mobile`) sharing the same guest-portal API
and ticket-card design, a CRM module (guest notes, tags, structured
preferences, aggregated guest profiles), and a staff console
(`apps/admin-web`) covering reservations, guests, QR check-in/out with a
camera scanner, the security checkpoint, access logs, and module toggles.

**Natural next milestones** (each is an isolated module behind
`requireModule`, so they can be built independently and priced separately):

- **POS** (food & beverage) — menu items, orders, ties into a guest's folio
- **Channel manager** — OTA (Expedia etc.) inventory/rate sync
- **Concierge** — guest service request ticketing
- **Revenue management** — dynamic pricing/promotions engine
- **Review management** — collect and respond to reviews
- **Analytics** — cross-module reporting/dashboards
- **Universal links for the mobile app** — requires a real production
  domain + `apple-app-site-association`/`assetlinks.json` (see
  `apps/guest-mobile/README.md`)
- Postgres Row-Level Security hardening (see Multi-tenancy section above)
- MFA (TOTP) — schema fields exist, login flow integration is pending
- DSAR export / automated retention purge job (see `docs/COMPLIANCE.md`)