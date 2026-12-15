# Change: Share a whole Tube list with one button

## Why
Lists in Tube were private to one device. Moving them needed the Settings export page. People want
to send a friend a whole list ("my road-trip mix") the way they send a link.

## What Changes
- A **Share** button on every saved list in Tube's Lists scope. It makes the existing encrypted
  short link (or a long link if the short-link server is unreachable), then opens the system share
  sheet or copies the link.
- The receiver sees "Add "<name>" to your lists?" with the real count of videos that will import.
- **Import hardening** (a stranger's link is untrusted input): web URLs only (http/https, 2048
  chars max), text clamped, at most 50 lists and 300 items per list, junk kinds and non-web rows
  dropped.
- Files saved on the sender's device only (`tglocal:`) cannot travel; the sender is told how many
  were left out.

## Impact
- Affected specs: `tube-lists`.
- Affected code: `utils/profileShare.js`, `components/player/ListRowActions.jsx`,
  `components/ui/ProfileImport.jsx` (+ tests and `scripts/verify-list-share.mjs`).
- Cost: $0. No new backend route (reuses `/api/move`).
- Risk / limits: re-importing a sender's updated list overwrites the receiver's copy of that list
  (existing behaviour, keyed per sender list); a very large list can fall back to a long link that
  some messaging apps truncate.
