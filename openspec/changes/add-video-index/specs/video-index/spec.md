## ADDED Requirements

### Requirement: Anonymous video catalogue
The system SHALL remember videos seen in search results or played, storing nothing about who searched or watched, and no search query.

#### Scenario: A search returns videos
- **WHEN** a search with Safe Search not "off" returns YouTube, Vimeo or Dailymotion videos
- **THEN** their key, title and channel are stored without delaying the response

#### Scenario: A browser reports a play
- **WHEN** the played video is not yet indexed
- **THEN** its title is taken from the platform, never from the request

### Requirement: Fallback results
The system SHALL append indexed videos to page one of a Videos search when YouTube is degraded or returns fewer than five results.

#### Scenario: YouTube quota is exhausted
- **WHEN** a Videos search reports `degraded: ["youtube"]`
- **THEN** matching indexed videos follow the fresh results

### Requirement: Retention
The system SHALL delete YouTube API data not seen again within 30 days and keep at most 500,000 rows, evicting never-played, oldest rows first.

#### Scenario: Stale API row
- **WHEN** an API-sourced row is older than 30 days
- **THEN** it is not returned and is removed at the next daily prune
