# Staff Console (admin web app)

The staff-facing web app for hotel teams: a revenue and occupancy dashboard,
properties and rooms, reservations, guests, QR check-in and check-out, the
security checkpoint, maintenance, payments, expenses, access logs, and the
switches for optional modules. React + Vite + Tailwind, talking to the same API
as the guest apps.

The visual design follows the dashboard reference supplied with the brief: a
light canvas, white rounded cards, one violet accent, a grouped sidebar with
a filled active pill, and a top bar with the property selector, date range,
notifications and **Add Property**.

## Run it

```bash
cd apps/admin-web
cp .env.example .env        # VITE_API_BASE_URL=http://localhost:4000/api/v1
npm install
npm run dev                 # http://localhost:5174
```

The API must allow this origin (`apps/api/.env`):

```
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:5174
```

## First run after this release

```bash
cd apps/api
npm install
npx prisma migrate dev --name add_dashboard_modules   # Payment, Expense, MaintenanceRequest tables + 3 module keys
npx prisma generate
npx prisma db seed            # new permissions, role grants, modules on for the demo hotel
npm run prisma:seed:demo      # optional: ~8 months of realistic data so the dashboard has something to show
```

Then **sign out and back in**: permissions are written into the login token.
`prisma:seed:demo` refuses to run if the demo hotel already has reservations,
and uses `@demo-seed.invalid` guest addresses that can't receive mail.

## What's on the dashboard, and where the numbers come from

| Widget | Source | Notes |
|---|---|---|
| Total properties | `Property` | "Across N locations" counts distinct cities |
| Total rooms / occupancy | `Room` + stays | Occupied on one night: today if it is in the range, else the nearest end |
| Room revenue | nights stayed × nightly rate | **Earned to date**: guests who checked in or out, up to today. Compared with the same number of days in the previous period |
| Revenue performance | monthly, 6M / 12M / YTD | Stacked: net income on top of expenses (needs Expenses). ADR = revenue per room-night sold; RevPAR = revenue per room-night available |
| Payment collection | `Payment` (Payments module) | Payments *due* in the period. Overdue = unpaid and past its due date (derived, never stored) |
| Maintenance overview | `MaintenanceRequest` (Maintenance module) | Open = open or assigned; urgent = urgent and not finished |

Sections belonging to an optional module that is off show a "switch this on"
card instead of an error. Without the Analytics module the dashboard is a plain
front-line view (arrivals, in-house, recent scans).

Known simplifications: everything is UTC (property time zones aren't applied);
mixed currencies are summed, not converted; RevPAR uses today's room count for
every month.

## Pages

Dashboard, Properties, Rooms (room types, add one room or a range, change status),
Guests, Reservations, Check-In / Out (camera scanner), Maintenance, Access Logs,
Payments, Expenses, Settings (modules). Each shows only if the role may use it
and, for optional ones, the hotel has the module on.

The **property selector** and **date range** in the top bar apply across the
console. Property choice is remembered in the browser; the date range applies to
the Dashboard, Payments and Expenses.

Not built: Vendors, Reports, Leases/Tenants (a hotel has reservations and
guests instead), and Help & Support. Payments records money received or owed;
it does not take card payments (that stays with Stripe/PayPal).

## Roles

The sidebar only shows what the signed-in role can use; the API enforces the
same rules. See `docs/ARCHITECTURE.md` for the full permission table.

## Check-in / Out screen

Three modes, each offered only if the role may use it: **Check-in**, **Check-out**
and **Security exit** (which only confirms departure). Scanning uses the device
camera (`html5-qrcode`), which browsers only allow on **HTTPS or `localhost`**.
There's a paste-the-code box as a fallback. A refused scan appears as a red
"Don't let them through" panel with the reason; every scan lands in the access log.

## Sessions

The access token lives in memory only. A reload restores the session from the
httpOnly refresh cookie. Refresh tokens are single-use and re-presenting one
revokes every session, so the client shares one in-flight refresh between
concurrent requests (`src/lib/api.ts`). Safari rejects `Secure` cookies on
`http://localhost`, so use Chrome, Edge or Firefox for local development.

## Layout

```
src/
  lib/            api client, auth + permissions, global filters, formatting, notification counts
  components/     Layout (sidebar + top bar), charts (SVG), ui primitives, icons, modals
  pages/          one file per screen
```

Charts are plain SVG, no charting library, so the bundle stays small.