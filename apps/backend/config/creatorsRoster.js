// Backend-side mirror of the creator roster's channel ids.
//
// The full roster (tagline, socials, refCode, featured flag) lives in the
// frontend at apps/frontend/src/content/creators.js — that file drives the
// /creators and /creator/:slug pages and has no reason to exist on the
// server. This file carries only what the feed adapter (routes/creators.js
// fetchCreatorsFeed) needs: id, name, and the YouTube channelId.
//
// KEPT IN SYNC BY HAND. Frontend and backend are separate module systems
// here (ESM vs CJS, separate deploys) with no shared package between them —
// the same duality already exists for PROVIDERS (frontend, socialProviders.js)
// vs BACKEND_PLATFORMS (backend, social.js). Add or remove a creator in BOTH
// files.
//
// `podcast: true` (backend-only flag) marks roster creators whose uploads are
// podcast episodes: the Feed's Podcasts shelf (services/PodcastVideoService)
// lists these FIRST, ahead of generic search results.
module.exports = [
  { slug: 'dark-waters-9', name: 'Dark Waters 9', channelId: 'UCZw8SuiTYSvPKmnMe8LDtpA', categories: ['reactions'] },
  { slug: 'true-story', name: 'True Story', channelId: 'UCQT9VG5hpLKp8of41fvDdtw', categories: ['reactions'] },
  { slug: 'bass-forge', name: 'Bass Forge', channelId: 'UCdcfgAjgP1OvNIFTWkbPV8Q' },
  { slug: 'wright-7x', name: 'Wright 7x', channelId: 'UC-ocTFTWBWI0b-wjYoCKuPg', categories: ['reactions'] },
  { slug: 'bryce-is-right', name: 'Bryce Is Right', channelId: 'UCmxXPdAg3iQaepCBO2JHjVA', categories: ['reactions'] },
  { slug: 'jon-levi', name: 'Jon Levi', channelId: 'UCCVP1ck3ucAgLJFJNlPWamw' },
  { slug: 'mind-unveiled', name: 'Mind Unveiled', channelId: 'UCQVBGSq7vdLanRbowiu163w' },
  { slug: 'xevi', name: 'Xevi', channelId: 'UC0UpxtDnri_fa5fB_PoAYhw', categories: ['reactions'] },
  { slug: 'stolen-timelines', name: 'Stolen Timelines', channelId: 'UCB9LqQNtyPPdW1prv0h8_5Q' },
  { slug: 'epicdaily', name: 'epicdaily', channelId: 'UCimX2_A-ncFiU9QoSOTJ12A', categories: ['reactions'] },
  { slug: 'barry-stepp', name: 'Barry Stepp', channelId: 'UCSwx_jY_zYBJtrIa1i-osMA', categories: ['reactions'] },
  { slug: 'space-weather-news', name: 'SpaceWeatherNews', channelId: 'UCTiL1q9YbrVam5nP2xzFTWQ', categories: ['science'] },
  { slug: 'dxmnitbobby', name: 'DxmnItBobby', channelId: 'UC59aErv1lJXCFZoruDmB4Og', categories: ['comedy'] },
  { slug: 'library-of-the-untold', name: 'Library of the Untold', channelId: 'UCur0Zbb7iwP95tVlxi5Q58A', categories: ['spirituality'] },
  { slug: 'jake-abdo', name: 'Jake Abdo', channelId: 'UCF_N19axxdvbVBhtLgWot3Q' },
  { slug: 'the-bema-podcast', name: 'The BEMA Podcast', channelId: 'UCT4XtjyX7j8ldZOb3XQdPeQ', podcast: true, categories: ['spirituality'] },
  { slug: 'roland-martin', name: 'Roland Martin', channelId: 'UCjXB7nX8bL2U2sje8d212Yw', podcast: true },
  { slug: 'the-why-files', name: 'The Why Files', channelId: 'UCIFk2uvCNcEmZ77g0ESKLcQ' },
  { slug: 'terror-teds-tales', name: "Terror Ted's Tales", channelId: 'UCQ0zBeV90nTR0ZZq03iT1kw' },
  { slug: 'melodysheep', name: 'melodysheep', channelId: 'UCR9sFzaG9Ia_kXJhfxtFMBA', categories: ['science'] },
  { slug: 'astral-legends', name: 'Astral Legends', channelId: 'UCIqi0z9b5UR-28hDDFEaKVQ', categories: ['spirituality'] },
  { slug: 'from-ego-to-i-am', name: 'From Ego to I AM', channelId: 'UCQJx9gpCj0rjjk4BrXqi6Qw', categories: ['spirituality'] },
  { slug: 'jaymez', name: 'Jaymez', channelId: 'UCA5OG8CrsXlh5MQdolEbl1g', categories: ['reactions'] },
  { slug: 'the-maverick-approach', name: 'The Maverick Approach', channelId: 'UC3r98C6gsWvT32s9B-8qIeQ' },
  { slug: 'ninjas-are-butterflies', name: 'Ninjas Are Butterflies', channelId: 'UCGo0VEAAJW0o0FZdQ-wmTmQ', categories: ['spirituality'] },
  { slug: '607-unc', name: '607 UNC Official Network', channelId: 'UCT9zo93qr8BrAz27Gt0W8Sw' },
  { slug: 'tweaker-geographic', name: 'Tweaker Geographic', channelId: 'UCsC8JMpIx8-AVrXrqROlqwQ', categories: ['comedy'] },
  { slug: 'ze-frank', name: 'Ze Frank', channelId: 'UCVpankR4HtoAVtYnFDUieYA', categories: ['science', 'comedy'] },
  { slug: 'casual-geographic', name: 'Casual Geographic', channelId: 'UC5Yo88QF-chdugJbAnB2tUw', categories: ['science', 'comedy'] },
  { slug: 'ryan-george', name: 'Ryan George', channelId: 'UCh9IfI45mmk59eDvSWtuuhQ', categories: ['comedy'] },
  { slug: 'almost-friday-tv', name: 'Almost Friday TV', channelId: 'UCCgK6peZI5-FKDCWzMIFk2A', categories: ['comedy'] },
  { slug: 'dont-tell-comedy', name: "Don't Tell Comedy", channelId: 'UC7MgijK9WL_EqCo1juUERwg', categories: ['comedy'] },
  { slug: 'dry-bar-comedy', name: 'Dry Bar Comedy', channelId: 'UCvlVuntLjdURVD3b3Hx7kxw', categories: ['comedy'] },
  { slug: 'kenny-vs-spenny', name: 'Kenny vs. Spenny', channelId: 'UCDbtWmkS6hyey4IBE1kaqrQ', categories: ['comedy'] },
  { slug: 'trailer-park-boys', name: 'Trailer Park Boys', channelId: 'UCvW9uSNy6Lytcnib1CdXrow', categories: ['comedy'] },
  { slug: 'kill-tony', name: 'Kill Tony', channelId: 'UCwzCMiicL-hBUzyjWiJaseg', categories: ['comedy'] },
];
