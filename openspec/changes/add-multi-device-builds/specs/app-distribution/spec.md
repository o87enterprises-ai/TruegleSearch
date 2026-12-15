## ADDED Requirements

### Requirement: Installs fit every form factor
The web app manifest SHALL NOT lock orientation, so the installed app rotates and resizes on
phones, tablets, laptops and TVs.

#### Scenario: Tablet or laptop install
- **WHEN** the PWA is installed on a landscape tablet or a desktop
- **THEN** it opens in the device's natural orientation and is not forced to portrait

### Requirement: One Android build for phones, tablets and TVs
The Android app SHALL declare a TV launcher entry and SHALL NOT require a touchscreen, so the
same package installs on Fire TV and Google TV as well as phones and tablets.

#### Scenario: Fire TV install
- **WHEN** the APK is sideloaded on a Fire TV or Android TV device
- **THEN** Truegle appears in the TV launcher and can be navigated with a D-pad remote

### Requirement: Stable release signing
Release builds SHALL be signed with one persistent release key so updates install over earlier
versions without uninstalling.

#### Scenario: Update over an existing install
- **WHEN** a newer release APK is installed on a device that has the previous release
- **THEN** it updates in place and keeps the user's local data

### Requirement: No paid step without approval
Builds that need a paid account or certificate SHALL NOT be started without the owner's explicit
approval of the cost.

#### Scenario: iPhone native app
- **WHEN** work on a native iOS app is proposed
- **THEN** it waits for the owner's approval of the annual developer fee
