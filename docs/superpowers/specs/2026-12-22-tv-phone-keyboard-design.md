# Type on the TV from a phone or computer (Truegle only)

Status: built (steps 1-5). Not yet merged or in a signed APK.

## Why
Typing with a TV remote is slow. The viewer should use the keyboard they already have.

## What the viewer sees
1. On TV, focusing a text box shows a "Type from phone" button.
2. It opens a panel at the top of the screen (the TV keyboard covers the bottom): a QR code and an 8-character code.
3. Phone: scan the QR. Computer: open `truegle.info/k` and enter the code.
4. That page has one text box and a Search button. Text appears in the TV's box as it is typed. Search submits it.
5. The panel closes once text arrives. The link lasts until 10 minutes idle or the TV page is closed.

Not included: typing into other TV apps, mouse or remote control, voice.

## Approaches
| Way | Trade-off |
|---|---|
| **Relay on the Render backend, server-sent events (picked)** | Works from any network. A few dozen lines, no new server library. |
| Direct device-to-device (WebRTC) | No text crosses the server, but needs a signalling relay anyway and is flaky in TV webviews. |
| Local network only | Needs a server inside the APK; does nothing for the website. |

## Design
**Code and encryption.** The TV makes a random 8-character code (no look-alike characters). Both sides derive from it:
a room id (SHA-256) and an AES-GCM key (PBKDF2). The server gets only the room id and ciphertext. The QR is
`https://truegle.info/k#CODE`; the part after `#` is never sent to a server.

**Backend** `routes/typing.js`, mounted at `/api/type`:
- `GET /:room` — server-sent event stream for the TV (`Cache-Control: no-store, no-transform`, heartbeat every 25 s).
- `POST /:room` — `{ blob }`, max 4 KB, forwarded to that room's TV; 404 if no TV is listening.
- Memory only. No database, no logging of rooms or blobs. One TV per room. Caps on total rooms and a rate limit
  per address. Assumes one backend instance.

**Messages** (encrypted): `{ n, text, submit }`. `text` is the whole box, so a lost message heals on the next one;
`n` increases so late ones are ignored. The sender page waits about 150 ms between keystrokes before sending.

**TV side** `components/tv/PhoneKeyboard.jsx`: only when the `tv` class is on. Remembers the last focused text
input or textarea, sets its value through the native setter and fires `input` so React sees it. `submit` calls
`form.requestSubmit()`, or sends an Enter key when there is no form.

**Sender page** `pages/TypePage.jsx` at `/k`.

**One new frontend dependency:** a small QR generator (`qrcode-generator`).

## Risks
- Anyone who sees the code on screen can type into that TV. Codes are short-lived and the TV shows when one is connected.
- A proxy could buffer the event stream. Check against the live backend first; fall back to polling.
- Render's free instance may be asleep: the panel shows "Connecting…" until it answers.
- Some search boxes may submit some other way than a form or Enter. Check each on a real TV.

## Build order
1. Backend route and tests (join, forward, no listener, size and rate limits).
2. Shared code/encrypt helper and tests.
3. Sender page `/k`.
4. TV button and panel, with tests for filling a React input and submitting.
5. End to end in two browser tabs (`?tv=1` and `/k`).
6. Merge to `main` (deploys Render and the website), then a signed APK with a new version, tried on the Fire Stick.
