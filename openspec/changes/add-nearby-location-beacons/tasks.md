## 1. Pairing and encryption (blocks everything that sends location)
- [x] 1.1 Location pairing + encryption in `mesh/beacon.js` (chat messages are still unencrypted)

## 2. Location and background
- [x] 2.1 Manifest: ACCESS_FINE_LOCATION on all versions, FOREGROUND_SERVICE_LOCATION / _CONNECTED_DEVICE
- [x] 2.2 (built; real-phone behaviour unverified until 2.3) Native foreground service owning GPS + BLE (the WebView is throttled in the background)
- [ ] 2.3 Two-phone test: screen off for 30 minutes, measure range and battery

## 3. Beacon and last known location
- [x] 3.1 Per-contact "share my location" toggle with a time limit and Stop (notification comes with 2.2)
- [x] 3.2 Position packet (<= 180 bytes); store newest fix per contact
- [x] 3.3 Offline map pins with age, distance and direction (accuracy circle and live arrow not built)

## 4. Trail
- [x] 4.1 Record own track (new point every 10 m moved), capped at 24 h on the device
- [x] 4.2 Timestamped batches; backfill on reconnect
- [x] 4.3 Draw trail on the map; "delete trail history" control
- [x] 4.4 Unit tests: encode/decode, gaps, backfill, expiry

## 5. Fallback and docs
- [x] 5.1 "Send my location by text" button — removed from the UI 2026-12-13 (panel is now Pair / Share location / Stop sharing; one press shares for 8 h, `SHARE_HOURS` in `mesh/BeaconPanel.jsx`)
- [x] 5.2 In-app limits text; privacy policy update
