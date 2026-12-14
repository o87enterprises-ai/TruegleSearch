# Change: Friend beacons, last known location and trails on the offline map

## Why
People using the Android app offline can get separated. Nearby already finds phones and passes
messages over BLE; the offline map and compass already work without internet. This joins them.

## What Changes
- **Beacon:** opt-in, per-contact sharing of GPS position over the existing Nearby link; contacts
  show as pins on the offline map with an age ("seen 4 min ago") and a compass arrow with distance.
- **Last known location:** the newest fix received from each contact is kept on the phone.
- **Trail:** each phone records its own track while sharing; contacts receive it in small batches
  and draw it, so you can walk their footsteps. Missed points backfill when back in range.
- **Background:** a foreground service (`location|connectedDevice`) with a visible notification,
  so sharing continues with the screen off.
- **Send my location by text:** one button composing an SMS with coordinates (user presses send).
  *Removed from the UI 2026-12-13 (owner: "no share via text, just a share button").*
- **Prerequisite - pairing and encryption.** Nearby traffic is currently plain JSON and the
  fingerprint is not authenticated (tasks 4.x of `add-offline-mesh-chat` are open). No location
  is sent until contacts are paired in person and the link is end-to-end encrypted.
  Built as ECDH P-256 with a commitment and a 6-digit code both people compare, then AES-GCM
  (WebCrypto, no new dependency) instead of Noise XX + QR. No forward secrecy; keys sit in app storage.

## Hard limits (state these in the UI)
- Bluetooth reach is tens of metres, less through walls or bodies. Beyond it nothing new arrives:
  you see where they were and their path up to the moment contact was lost.
- GPS needs no internet but is poor indoors.
- Android only. iOS and web cannot do this.
- Going further needs multi-hop relay (other phones in between), LoRa hardware, or an internet
  server. All are out of scope; the server option conflicts with the no-tracking stance.

## Impact
- Affected specs: `offline-mesh`.
- Affected code: `apps/android` (precise location permission, foreground service, plugin),
  `apps/frontend/src/mesh/`, offline map layer in `apps/frontend/src/components/map/`,
  privacy policy text.
- Cost: $0. No backend change.
- Risk: battery drain; some phone makers kill background services; location is sensitive data.
