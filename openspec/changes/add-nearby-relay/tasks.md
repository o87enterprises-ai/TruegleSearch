## 1. Engine
- [x] 1.1 `mesh/relay.js`: envelope, dedupe, store, caps, spray limit, hop limit, expiry
- [x] 1.2 Unit tests: crossing a gap A-B-C, loops, caps, expiry, addressed envelopes, bad packets

## 2. Wiring
- [x] 2.1 `mesh/useRelay.js`: attach to peer/data events, sync on peer sighting and every 10 s
- [x] 2.2 Emergency board panel on the Nearby page (post, list with age and hops, clear)
- [x] 2.3 Privacy policy: broadcasts are public and carried by other phones

## 3. Field test
- [ ] 3.1 Three phones in a line (A and C out of each other's range): broadcast from A reaches C
- [ ] 3.2 Measure battery over 30 minutes with the relay on
