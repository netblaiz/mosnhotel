# Compliance Notes

This is engineering-level documentation of what the platform implements
today and what remains a deployment/legal responsibility of the operator.
**This is not legal advice** — consult qualified counsel for your specific
jurisdictions before launch.

## Guest notifications (email/SMS)

The booking-confirmation email/SMS sent by the `notifications` module is
**transactional** — it confirms an operational detail of a stay the guest
already booked (their check-in link), not a promotion. This distinction
matters legally in most jurisdictions (e.g. CAN-SPAM in the US treats
transactional email differently from commercial email; SMS carrier/TCPA
guidance is generally stricter about marketing texts than operational
ones) — transactional messages typically don't require the same opt-in
consent as marketing does. That said:

- The `Guest.marketingOptIn` flag is intentionally **separate** from and
  **not required** for these transactional sends — don't wire it in as a
  gate here, and don't reuse this notification channel for promotional
  content without adding proper opt-in/opt-out handling first.
- The SMS template still includes a "Reply STOP to opt out" line as a
  courtesy and common carrier best-practice, even though it's not
  necessarily a legal requirement for a purely transactional message.
- **Before sending real guest communications**, confirm the specific
  transactional-vs-marketing rules for every jurisdiction you operate in —
  this varies by country and this codebase does not attempt to enforce
  jurisdiction-specific rules automatically.

## Payment data (PCI DSS)

The platform **never stores raw cardholder data**. Payments are delegated to
Stripe/PayPal (see architecture diagram — `External integrations`), which
means the vast majority of PCI DSS scope sits with the payment processor, not
this application, provided you:

- Only ever use Stripe/PayPal's hosted fields, Elements, or redirect flows —
  never pass raw card numbers through your own backend or logs.
- Do not add a "store card number" field anywhere in the schema. If you need
  to store a payment method reference, store the processor's **token**
  (e.g. Stripe `payment_method` id), not card data.
- Keep webhook signature verification in place for any Stripe/PayPal webhook
  handler you add later.

### The Payments module and card data

The optional Payments module is a **ledger**: it records an amount, a method
label (card, cash, bank transfer, other), a status, a due date and an external
reference such as a processor transaction id or receipt number. It never takes
a card payment and has no field for a card number, expiry or CVV.

One thing to watch: `note` and `reference` are free text. Staff must be told
never to type card numbers into them, because that would bring the system into
PCI scope. Taking the actual card payment stays with Stripe/PayPal hosted
fields, as described above.

## Guest data privacy (GDPR-style rights)

The `Guest` model includes the groundwork for consent-based processing:

- `consentGivenAt` — recorded at guest creation; the API rejects guest
  creation without explicit consent (`consentGiven: true` required).
- `marketingOptIn` — separate, opt-in-only flag; never bundled with the
  consent-to-process-for-service checkbox.
- `dataRetentionUntil` — set automatically (default 2 years post-creation)
  as a scheduled-purge marker. **A scheduled job to actually purge/anonymize
  guest records past this date is not yet implemented** — this is a
  near-term follow-up (see "Not yet implemented" below).
- PII fields are encrypted at rest and only ever decrypted through
  `getGuestWithPii`, which is permission-gated and audit-logged on every call
  — supports "right to access" requests with a clean audit trail of who
  accessed a given guest's data and when.

**Not yet implemented, flagged for the next milestone:**
- Automated data subject access request (DSAR) export endpoint.
- Automated right-to-erasure / anonymization job.
- Configurable, per-jurisdiction retention periods (currently a single
  platform-wide default).

## Hospitality guest-registration requirements

Many jurisdictions require hotels to record and, in some cases, report guest
identity information (passport/national ID, nationality) for stays — often
to local police or a national registration system (the specifics vary
significantly by country and are **not implemented as an integration** in
this milestone, since requirements differ per property's `country` field on
the `Property` model).

What's in place to support this:
- `Guest.idDocumentType` / `idDocumentNumberEnc` / `nationality` capture the
  fields most jurisdictions require.
- `Property.country` (ISO 3166-1 alpha-2) is available to key
  jurisdiction-specific logic off of.
- The audit trail (`AuditLog`, `AccessLog`) provides the "who checked in,
  when, verified by whom" record most registration regimes expect.

**Before launching in a specific country**, confirm the local guest
registration/reporting obligation and, if a government reporting API exists,
add it as an integration gated behind property `country` — this is
explicitly out of scope for this generic starting milestone since it's not a
one-size-fits-all requirement.

## Access control / physical security audit trail

- Every checkpoint scan (front desk, room door, security exit, parking) is
  logged in `AccessLog` with a typed result, timestamp, device ID, and
  scanning staff member — sufficient for an incident investigation or a
  routine security audit.
- Checkout is only considered "confirmed" at a security checkpoint when a
  `SECURITY_EXIT`-purpose QR (auto-issued at front-desk checkout) is
  successfully verified there — giving security staff a clear
  granted/denied signal rather than relying on visual ID checks alone.

## Module-based cost control

All modules beyond core PMS (POS, Channel Manager, CRM, Concierge, Revenue
Management, Review Management, Access Control hardware integration,
Analytics, Group Booking) are represented by `TenantModule` records and
enforced via `requireModule()` middleware — a tenant is only ever billed for,
and only ever has API access to, the modules explicitly enabled on their
account. Disabling a module immediately blocks its routes (cache TTL: 60s).

## Summary of what's implemented vs. operator responsibility

| Area | Implemented in code | Operator/deployment responsibility |
|---|---|---|
| Cardholder data | Never stored; delegated to Stripe/PayPal | Use hosted payment fields; maintain your own PCI SAQ-A eligibility |
| PII encryption at rest | AES-256-GCM field-level | Rotate `FIELD_ENCRYPTION_KEY` via a proper KMS in production, not a `.env` file |
| Consent tracking | `consentGivenAt`, `marketingOptIn` | Ensure guest-facing consent language meets local law |
| Data retention | `dataRetentionUntil` field set | Build/schedule the purge job before processing real guest data at scale |
| DSAR / erasure | Audit-logged PII read endpoint exists | Build a formal export/erasure workflow before GDPR-scope launch |
| Guest ID registration reporting | Fields captured; no gov't API integration | Confirm and implement per-country reporting obligations |
| Access audit trail | `AccessLog` + `AuditLog` | Define retention/review policy for these logs per local law |