## ADDED Requirements

### Requirement: Works with the existing offline setup
Pairing, beacons, last known location and trails SHALL work in airplane mode with Bluetooth and location on, inside the existing `/offline` map and Nearby screens, using the bundled app code and the map tiles already saved on the phone. No new server, download or account SHALL be required.

#### Scenario: No signal
- **WHEN** two paired phones in airplane mode (Bluetooth and location on) are in range
- **THEN** each sees the other's pin and trail on the offline map

#### Scenario: Area not saved
- **WHEN** a pin falls where no map tiles are saved
- **THEN** the pin, trail, distance and compass arrow still show over a blank background

### Requirement: Opt-in location sharing
The app SHALL send location only to contacts the user paired in person and switched sharing on for, only end-to-end encrypted, and never to a server.

#### Scenario: Unpaired phone in range
- **WHEN** an unpaired Truegle phone is nearby
- **THEN** it receives no location data

#### Scenario: Sharing stopped
- **WHEN** the user taps Stop or the time limit ends
- **THEN** no further positions are recorded or sent

### Requirement: Last known location
The app SHALL keep the newest position received from each contact and show it on the offline map with its age.

#### Scenario: Contact walks out of range
- **WHEN** no position has arrived for a contact
- **THEN** their pin stays at the last fix, labelled with how long ago it was

### Requirement: Contact trail
The app SHALL draw the path received from a contact and backfill missed points when they return to range, keeping at most 24 hours.

#### Scenario: Reconnect after a gap
- **WHEN** a contact comes back into range
- **THEN** the points recorded during the gap are delivered and the trail is completed
