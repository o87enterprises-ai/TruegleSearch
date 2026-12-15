## ADDED Requirements

### Requirement: Share a whole list
Each saved list in Tube's Lists scope SHALL have a Share button that produces a link to the
entire list and opens the system share sheet, or copies the link where none exists.

#### Scenario: Friend opens the link
- **WHEN** a friend with Truegle opens the shared link
- **THEN** they are asked to add the list, shown its name and video count, and nothing is saved
  until they confirm

#### Scenario: Device-only files
- **WHEN** a list contains files saved only on the sender's device
- **THEN** those files are left out and the sender is told how many

### Requirement: Untrusted links are sanitised
Importing a shared link SHALL accept only http and https media URLs, clamp text, and cap lists and
items, so a hostile link cannot inject scripts or flood storage.

#### Scenario: Hostile link
- **WHEN** a link contains a `javascript:` URL or thousands of items
- **THEN** the bad rows are dropped and the rest is capped before saving
