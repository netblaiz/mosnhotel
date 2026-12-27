# Security — OWASP Alignment

This document maps concrete implementation choices in this codebase to the
OWASP Top 10 (2021) and relevant ASVS controls. It is a living document —
update it whenever a new module or endpoint is added.

## A01:2021 — Broken Access Control

- Every tenant-scoped table carries `tenantId`; every query in the service
  layer filters by `req.auth.tenantId` (never a client-supplied tenant id
  alone). See `enforceTenantMatch` in `rbac.middleware.ts` for defense in depth.
- RBAC is permission-based, not role-name-based: `requirePermission('guest:read_pii')`,
  not `if (role === 'MANAGER')`. Permissions are baked into the JWT at login.
- PII reads (`GET /guests/:id/pii`) require a **separate, narrower**
  permission than basic guest reads — least privilege by default.
- QR verification endpoints require a `qr:verify` permission held by staff/
  device identities — a guest's own token cannot verify itself.

## A02:2021 — Cryptographic Failures

- Passwords: Argon2id (OWASP-recommended, memory-hard).
- Guest PII (ID document number, date of birth): AES-256-GCM field-level
  encryption at rest (`utils/crypto.ts`), independent of disk/volume
  encryption at the infrastructure layer.
- Refresh tokens and QR token hashes: stored as SHA-256 hashes only — raw
  values exist solely in the response to the client and inside the signed
  JWT, never persisted in plaintext.
- QR payloads: HS256-signed JWTs with a dedicated `QR_SIGNING_SECRET`
  (separate from auth secrets, so a QR-signing-key compromise doesn't expose
  staff sessions and vice versa).
- TLS termination is expected at the load balancer / ingress; `app.set('trust
  proxy', 1)` and `Secure` cookies assume HTTPS end-to-end in production.

## A03:2021 — Injection

- All DB access goes through Prisma's parameterized query builder — no raw
  string-concatenated SQL anywhere in the codebase.
- All request input is validated with Zod schemas (`validate.middleware.ts`)
  before touching business logic; schemas use `.strict()` to reject unknown
  fields (parameter pollution / mass-assignment prevention).
- `hpp()` middleware strips duplicate query-string parameters.

## A04:2021 — Insecure Design

- QR tokens are **short-lived, single-use, purpose-scoped** by design (not
  bolted on after the fact) — see `docs/QR_SECURITY.md`-equivalent notes in
  `qr.service.ts` for the full threat model.
- Account lockout after N failed logins (configurable), with a time-boxed
  lockout window rather than a permanent lock (denial-of-service via forced
  lockout is a known anti-pattern of permanent locks).
- Refresh token **reuse detection**: presenting an already-rotated refresh
  token revokes the entire session family for that user, treating reuse as a
  signal of token theft.

## A05:2021 — Security Misconfiguration

- Environment variables are validated at boot with Zod; the process refuses
  to start on missing/weak secrets rather than silently using an insecure
  default (`config/env.ts`).
- Helmet sets CSP, HSTS (production only), `X-Content-Type-Options`,
  `Referrer-Policy: no-referrer`, and disables `X-Powered-By`.
- CORS uses an explicit allow-list (`CORS_ALLOWED_ORIGINS`) — no wildcard
  origin in production.
- Docker: multi-stage build, non-root `appuser`, minimal Alpine base, no dev
  dependencies in the runtime image.

## A06:2021 — Vulnerable and Outdated Components

- `npm audit --audit-level=moderate` runs in CI and fails the build on
  known-vulnerable dependencies.
- Trivy container scan runs in CI against the built image for CRITICAL/HIGH
  CVEs.
- Recommend enabling Dependabot (or Renovate) on the repository for automated
  dependency update PRs.

## A07:2021 — Identification and Authentication Failures

- Login responses are shape-identical whether the account doesn't exist, the
  password is wrong, or the tenant is inactive — avoids user enumeration.
- Rate limiting is stricter on `/auth/login` and `/auth/refresh` (10 requests
  / 15 min per IP by default) than the global API limit.
- JWT `alg` is explicitly pinned to `HS256` on verification (never trusts an
  attacker-supplied `alg: none` or algorithm-confusion payload).
- MFA fields (`mfaEnabled`, `mfaSecretEnc`) are present in the schema as an
  extension point — TOTP enrollment/verification is a near-term follow-up,
  not yet wired into the login flow in this milestone.

## A08:2021 — Software and Data Integrity Failures

- CI pipeline runs from a pinned Node version and lockfile-based `npm ci`
  (not `npm install`) for reproducible builds.
- QR payload integrity is guaranteed by HMAC signature — any modification to
  reservation/guest/purpose fields invalidates the signature.

## A09:2021 — Security Logging and Monitoring Failures

- `AuditLog` is an append-only table capturing actor, action, entity,
  IP/user-agent, and metadata for every sensitive action: logins (success
  and failure), PII reads, QR issuance, every QR verification attempt
  (granted or denied, with reason), reservation status changes, module
  toggles.
- `AccessLog` is the dedicated security-checkpoint trail: every scan at
  every physical checkpoint (front desk, room door, security exit), with a
  typed `AccessResult` (`GRANTED`, `DENIED_EXPIRED`, `DENIED_REUSED`,
  `DENIED_INVALID_SIGNATURE`, `DENIED_REVOKED`, `DENIED_WRONG_PURPOSE`) —
  this is the artifact security staff and auditors pull up.
- Structured logging (Pino) with explicit redaction of secrets/PII fields
  before anything reaches log aggregation (Sentry/CloudWatch/etc.).
- `SENTRY_DSN` is wired as a config option for error monitoring integration.

## A10:2021 — Server-Side Request Forgery (SSRF)

- The `notifications` module makes outbound HTTP requests to Postmark and
  Twilio — but both destinations are **hardcoded constants**
  (`api.postmarkapp.com`, `api.twilio.com`), never derived from user or
  tenant input. There is no code path where a request body or database
  value influences the outbound URL, which is what actually prevents SSRF
  here (not just "it's a known API").
- No other user-supplied URLs are fetched server-side in this milestone. If/
  when OTA channel-manager integrations or webhook callbacks are added
  (destinations that legitimately vary per tenant), outbound requests must
  go through an allow-listed destination check at that point — flagged here
  as a requirement for that future module.

---

## QR Token Threat Model (summary)

**Threat:** a guest (or someone who obtained a screenshot of a guest's QR)
attempts to present it again, or a different person attempts to impersonate
the original guest using a captured code.

**Mitigations, all required to pass simultaneously:**

1. **Signature + expiry** — HMAC-signed JWT with a short TTL (default 15 min
   for check-in/checkout, configurable). A stale screenshot fails on `exp`.
2. **Single-use nonce, enforced atomically in Redis** (`SET NX EX`) — the
   *first* scan to reach Redis wins, even if two devices scan the same code
   within milliseconds of each other. This is what actually prevents reuse,
   not just the DB check, which would have a race window under concurrent
   requests.
3. **Server-side state check** — the `QrToken` row must be `ACTIVE`; manually
   revoked or already-used tokens are rejected even if the JWT itself is
   still cryptographically valid and unexpired.
4. **Purpose binding** — a `CHECK_IN` token cannot be used where a
   `SECURITY_EXIT` scan is expected, and vice versa; each purpose is checked
   explicitly by the verifying endpoint.

Every attempt — successful or not — is written to `AccessLog` with the
specific denial reason, so a hotel can investigate any anomaly after the
fact (e.g. a spike in `DENIED_REUSED` at one door could indicate a guest
sharing their QR with a companion, which is worth a policy conversation
even though the system correctly blocked the second use).
