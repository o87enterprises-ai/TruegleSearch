## ADDED Requirements

### Requirement: Store-and-forward relay
The app SHALL carry other phones' relay envelopes and hand them to phones it meets that have not
seen them, without any network or server.

#### Scenario: Message crosses a gap
- **WHEN** phone A posts a broadcast, phone B meets A, then B walks into range of phone C that never met A
- **THEN** C receives the broadcast through B

#### Scenario: No loops
- **WHEN** an envelope reaches a phone that has already seen its id
- **THEN** it is ignored and not forwarded again

### Requirement: Bounded and cheap
The relay SHALL forward an envelope at most 6 hops, keep it at most 24 hours, store at most 200
envelopes (at most 20 per origin), give each envelope to at most 8 distinct phones, and send at
most 5 envelopes per meeting.

#### Scenario: Hop limit
- **WHEN** an envelope has used its 6th hop
- **THEN** the receiving phone shows it but does not forward it

#### Scenario: Flooding origin
- **WHEN** one origin sends more than 20 envelopes
- **THEN** the oldest of that origin's envelopes are dropped

### Requirement: Public board is labelled public
The app SHALL tell the user a broadcast is readable by every phone that carries it before it is
sent, and SHALL show each received broadcast with its age and hop count.

#### Scenario: Posting
- **WHEN** the user posts a broadcast
- **THEN** the screen states that it is public and unverified, and the post is kept on this phone
  to be handed on

### Requirement: Addressed envelopes are delivered only to the addressee
An envelope with a destination SHALL be shown only on the phone whose fingerprint matches, and
carried unread by all others.

#### Scenario: Stranger carries it
- **WHEN** a phone that is not the destination carries an addressed envelope
- **THEN** it is not shown there and is handed on until it reaches the destination or expires
