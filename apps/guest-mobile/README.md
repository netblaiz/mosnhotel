# Guest Mobile App

React Native (Expo) port of the guest-facing web app — same ticket-card
design, same `guest-portal` API, same four states (pre-arrival / checked-in
/ checked-out / inactive). If you've used `apps/guest-web`, this will feel
identical; the difference is purely the shell (native app vs. browser tab).

## Setup

```bash
cd apps/guest-mobile
npm install
```

You'll need the [Expo Go](https://expo.dev/client) app on your phone (iOS
App Store / Google Play) for the fastest way to test, or an iOS
simulator/Android emulator if you have those set up already.

## Pointing at your API

**Important**: if you're testing on a physical phone, `localhost` in the API
URL means *the phone itself*, not your dev machine. Find your computer's LAN
IP address (e.g. `192.168.1.50`) and start Expo with:

```bash
API_BASE_URL=http://192.168.1.50:4000/api/v1 npx expo start
```

Your phone and dev machine need to be on the same Wi-Fi network. If you're
using an iOS/Android **simulator/emulator** instead of a physical device,
`localhost` usually does work (Android emulator specifically needs
`10.0.2.2` instead of `localhost` — Expo handles this automatically in most
cases, but if it doesn't, use that address explicitly).

## Running it

```bash
npx expo start
```

Scan the QR code Expo prints with your phone's camera (iOS) or the Expo Go
app (Android).

## Testing the actual guest flow

Since there's no real email/SMS provider wired up yet (or if you're still on
`console` mode), grab a `guestPortalUrl` the same way as for the web app —
either from the Postman "Create Reservation" response's `guestPortalLinks`
field, or from your API server's terminal log.

That URL looks like `http://localhost:5173/stay?token=xxxxx` — it's a *web*
URL (meant for the browser app), not a native deep link. To open it in this
native app instead during testing, you have two options:

1. **Manual entry (works immediately, no extra setup)**: copy just the
   `token=...` value from that URL, open the mobile app, and paste it into
   the "Enter your stay link" screen it shows when there's no deep link.
2. **Native deep link** (`hospitalitysaas://stay?token=...`): works if you
   construct the URL with the app's own scheme instead of the web one — you
   can test this by running, e.g., `npx uri-scheme open "hospitalitysaas://stay?token=xxxxx" --ios`.

## Going to production: universal links

Right now, an SMS/email sent to a guest links to the **web app**
(`GUEST_PORTAL_BASE_URL`), not this native app — so if the native app is
installed, tapping that link still opens the browser, not the app. Making
the same link open the native app *when installed*, and fall back to the
web app otherwise, requires **Universal Links (iOS)** / **App Links
(Android)** — which need:

- A real, owned domain (not `localhost`) for `GUEST_PORTAL_BASE_URL`
- An `apple-app-site-association` file hosted at that domain (iOS)
- An `assetlinks.json` file hosted at that domain (Android)
- App Store / Play Store listings with matching bundle/package identifiers

This is a deliberate deployment-time step, not something that can be fully
wired up without those real, verified assets — flagged here so it isn't a
surprise later. Once you have a production domain, this is a well-trodden
Expo config addition (`associatedDomains` in `app.config.ts`).