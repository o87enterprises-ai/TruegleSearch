# Change: Multi-hop relay for Nearby (store-and-forward over Bluetooth)

## Why
Nearby reaches one Bluetooth hop (tens of metres). In an emergency the people who can help are
usually further away than that, but there are phones in between. If every phone with Truegle
carries other people's small messages onward, reach grows with each phone that has the app, with
no network, server or account. This is the highest survival value per hour of work after the
screen-off test.

## What Changes
- **Relay engine** (`mesh/relay.js`, pure and unit-tested): a bounded store-and-forward queue.
  A phone that meets another phone hands over messages the other has not seen; the receiver
  delivers what is addressed to it (or to everyone) and keeps the rest to carry onward.
- **Emergency board (v1 use):** a short public broadcast ("SOS: 3 injured, Elm St shelter, need
  water") that spreads outward hop by hop, shown on every phone that receives it with its age and
  hop count. Public by design; the UI says so before sending.
- **Addressed messages:** the envelope supports a destination fingerprint so end-to-end encrypted
  payloads (paired contacts, location frames) can be carried by strangers who cannot read them.
  Only the broadcast board is exposed in the UI in this change.
- **Limits that keep it safe and cheap:** max 6 hops, 24 h lifetime, 200 stored items, 20 per
  origin, 8 copies handed out per item per phone (spray limit), 5 items per contact meeting,
  56 bytes of text (one Bluetooth write). Duplicate ids are dropped, so loops cannot happen.

## Hard limits (state in the UI)
- It only moves when phones physically move or sit in a chain within Bluetooth range of each
  other. There is no delivery guarantee and no acknowledgement; "sent" means "handed to a nearby
  phone", not "read".
- Broadcasts and envelope headers (origin, destination, age) are visible to every phone that
  carries them. Never put secrets in a broadcast. Anyone can post one, so treat them as unverified.
- Android only (same as Nearby). Each carrier spends a little battery and 200 small records of
  storage.

## Out of scope
- Encrypting ordinary Nearby chat or routing it through strangers (needs the pairing work in
  `add-offline-mesh-chat` 4.x first).
- Signed or verified broadcasts, moderation, desktop or iOS relays, LoRa.

## Impact
- Affected specs: `offline-mesh`.
- Affected code: `apps/frontend/src/mesh/` only (engine, hook, board panel, Nearby page); no
  native or manifest change, because the existing text packets carry the envelope.
- Cost: $0. No backend.
- Risk: spam or false alarms on the board (mitigated by per-origin and total caps, age display and
  a clear-board button); battery from extra Bluetooth sends (bounded by the caps above).
