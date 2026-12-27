/**
 * Creator hub roster — single source of truth.
 *
 * Each creator gets a /creator/<slug> page that pulls their latest uploads live
 * from YouTube's free per-channel RSS feed (proxied via
 * /api/creators/:channelId/videos) and plays them in the existing on-site
 * player (utils/videoEmbed.js — YouTube's OFFICIAL embed, so the creator keeps
 * every view and every ad dollar). Add a partner by appending an entry here.
 *
 * `channelId` is the "UC…" id (resolved from each @handle). `tagline` is left
 * blank intentionally — fill with the creator's own words rather than a guess.
 * `categories` puts them on the Feed's Browse rows (config/feedCategories.js).
 * `refCode` is the per-creator attribution tag for the ?ref traffic split (phase 2).
 */
export const CREATORS = [
  {
    slug: 'dark-waters-9', name: 'Dark Waters 9', tagline: '',
    channelId: 'UCZw8SuiTYSvPKmnMe8LDtpA',
    channelUrl: 'https://www.youtube.com/@darkwaters9',
    avatar: null, refCode: 'dark-waters-9', featured: true, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@darkwaters9' }],
  },
  {
    slug: 'true-story', name: 'True Story', tagline: '',
    channelId: 'UCQT9VG5hpLKp8of41fvDdtw',
    channelUrl: 'https://www.youtube.com/@tstory-a2w',
    avatar: null, refCode: 'true-story', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@tstory-a2w' }],
  },
  {
    slug: 'bass-forge', name: 'Bass Forge', tagline: '',
    channelId: 'UCdcfgAjgP1OvNIFTWkbPV8Q',
    channelUrl: 'https://www.youtube.com/@bassforge_us',
    avatar: null, refCode: 'bass-forge', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@bassforge_us' }],
  },
  {
    slug: 'wright-7x', name: 'Wright 7x', tagline: '',
    channelId: 'UC-ocTFTWBWI0b-wjYoCKuPg',
    channelUrl: 'https://www.youtube.com/@wright7x',
    avatar: null, refCode: 'wright-7x', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@wright7x' }],
  },
  {
    slug: 'bryce-is-right', name: 'Bryce Is Right', tagline: '',
    channelId: 'UCmxXPdAg3iQaepCBO2JHjVA',
    channelUrl: 'https://www.youtube.com/@bryceisrite',
    avatar: null, refCode: 'bryce-is-right', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@bryceisrite' }],
  },
  {
    slug: 'jon-levi', name: 'Jon Levi', tagline: '',
    channelId: 'UCCVP1ck3ucAgLJFJNlPWamw',
    channelUrl: 'https://www.youtube.com/@jonlevichannel',
    avatar: null, refCode: 'jon-levi', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@jonlevichannel' }],
  },
  {
    slug: 'mind-unveiled', name: 'Mind Unveiled', tagline: '',
    channelId: 'UCQVBGSq7vdLanRbowiu163w',
    channelUrl: 'https://www.youtube.com/@mindunveiled',
    avatar: null, refCode: 'mind-unveiled', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@mindunveiled' }],
  },
  {
    slug: 'xevi', name: 'Xevi', tagline: '',
    channelId: 'UC0UpxtDnri_fa5fB_PoAYhw',
    channelUrl: 'https://www.youtube.com/@xeviuniverse',
    avatar: null, refCode: 'xevi', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@xeviuniverse' }],
  },
  {
    slug: 'stolen-timelines', name: 'Stolen Timelines', tagline: '',
    channelId: 'UCB9LqQNtyPPdW1prv0h8_5Q',
    channelUrl: 'https://www.youtube.com/@stolentimeline',
    avatar: null, refCode: 'stolen-timelines', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@stolentimeline' }],
  },
  {
    slug: 'epicdaily', name: 'epicdaily', tagline: '',
    channelId: 'UCimX2_A-ncFiU9QoSOTJ12A',
    channelUrl: 'https://www.youtube.com/@epicdaily369',
    avatar: null, refCode: 'epicdaily', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@epicdaily369' }],
  },
  {
    slug: 'barry-stepp', name: 'Barry Stepp', tagline: '',
    channelId: 'UCSwx_jY_zYBJtrIa1i-osMA',
    channelUrl: 'https://www.youtube.com/@barrystepp',
    avatar: null, refCode: 'barry-stepp', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@barrystepp' }],
  },
  {
    slug: 'space-weather-news', name: 'SpaceWeatherNews', tagline: '',
    channelId: 'UCTiL1q9YbrVam5nP2xzFTWQ',
    channelUrl: 'https://www.youtube.com/@SpaceWeatherNewsS0s',
    avatar: null, refCode: 'space-weather-news', featured: false, categories: ['science'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@SpaceWeatherNewsS0s' }],
  },
  {
    slug: 'dxmnitbobby', name: 'DxmnItBobby', tagline: '',
    channelId: 'UC59aErv1lJXCFZoruDmB4Og',
    channelUrl: 'https://www.youtube.com/@dxmnitbobby',
    avatar: null, refCode: 'dxmnitbobby', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@dxmnitbobby' }],
  },
  {
    slug: 'library-of-the-untold', name: 'Library of the Untold', tagline: '',
    channelId: 'UCur0Zbb7iwP95tVlxi5Q58A',
    channelUrl: 'https://www.youtube.com/@libraryoftheuntold',
    avatar: null, refCode: 'library-of-the-untold', featured: false, categories: ['spirituality'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@libraryoftheuntold' }],
  },
  {
    slug: 'jake-abdo', name: 'Jake Abdo', tagline: '',
    channelId: 'UCF_N19axxdvbVBhtLgWot3Q',
    channelUrl: 'https://www.youtube.com/@thejakeabdo',
    avatar: null, refCode: 'jake-abdo', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@thejakeabdo' }],
  },
  {
    slug: 'the-bema-podcast', name: 'The BEMA Podcast', tagline: '',
    channelId: 'UCT4XtjyX7j8ldZOb3XQdPeQ',
    channelUrl: 'https://www.youtube.com/@thebemapodcast',
    avatar: null, refCode: 'the-bema-podcast', featured: false, categories: ['spirituality'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@thebemapodcast' }],
  },
  {
    slug: 'roland-martin', name: 'Roland Martin', tagline: '',
    channelId: 'UCjXB7nX8bL2U2sje8d212Yw',
    channelUrl: 'https://www.youtube.com/@rolandsmartin',
    avatar: null, refCode: 'roland-martin', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@rolandsmartin' }],
  },
  {
    slug: 'the-why-files', name: 'The Why Files', tagline: '',
    channelId: 'UCIFk2uvCNcEmZ77g0ESKLcQ',
    channelUrl: 'https://www.youtube.com/@TheWhyFiles',
    avatar: null, refCode: 'the-why-files', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@TheWhyFiles' }],
  },
  {
    slug: 'terror-teds-tales', name: "Terror Ted's Tales", tagline: '',
    channelId: 'UCQ0zBeV90nTR0ZZq03iT1kw',
    channelUrl: 'https://www.youtube.com/@Terrortedstales',
    avatar: null, refCode: 'terror-teds-tales', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@Terrortedstales' }],
  },
  {
    slug: 'melodysheep', name: 'melodysheep', tagline: '',
    channelId: 'UCR9sFzaG9Ia_kXJhfxtFMBA',
    channelUrl: 'https://www.youtube.com/@melodysheep',
    avatar: null, refCode: 'melodysheep', featured: false, categories: ['science'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@melodysheep' }],
  },
  {
    slug: 'astral-legends', name: 'Astral Legends', tagline: '',
    channelId: 'UCIqi0z9b5UR-28hDDFEaKVQ',
    channelUrl: 'https://www.youtube.com/@astrallegends',
    avatar: null, refCode: 'astral-legends', featured: false, categories: ['spirituality'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@astrallegends' }],
  },
  {
    slug: 'from-ego-to-i-am', name: 'From Ego to I AM', tagline: '',
    channelId: 'UCQJx9gpCj0rjjk4BrXqi6Qw',
    channelUrl: 'https://www.youtube.com/@fromegotoiam',
    avatar: null, refCode: 'from-ego-to-i-am', featured: false, categories: ['spirituality'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@fromegotoiam' }],
  },
  {
    slug: 'jaymez', name: 'Jaymez', tagline: '',
    channelId: 'UCA5OG8CrsXlh5MQdolEbl1g',
    channelUrl: 'https://www.youtube.com/@Jaymez',
    avatar: null, refCode: 'jaymez', featured: false, categories: ['reactions'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@Jaymez' }],
  },
  {
    slug: 'the-maverick-approach', name: 'The Maverick Approach', tagline: '',
    channelId: 'UC3r98C6gsWvT32s9B-8qIeQ',
    channelUrl: 'https://www.youtube.com/@maverickapproach',
    avatar: null, refCode: 'the-maverick-approach', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@maverickapproach' }],
  },
  {
    slug: 'ninjas-are-butterflies', name: 'Ninjas Are Butterflies', tagline: '',
    channelId: 'UCGo0VEAAJW0o0FZdQ-wmTmQ',
    channelUrl: 'https://www.youtube.com/@ninjasarebutterfliesshow',
    avatar: null, refCode: 'ninjas-are-butterflies', featured: false, categories: ['spirituality'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@ninjasarebutterfliesshow' }],
  },
  {
    slug: '607-unc', name: '607 UNC Official Network', tagline: '',
    channelId: 'UCT9zo93qr8BrAz27Gt0W8Sw',
    channelUrl: 'https://www.youtube.com/@607unc',
    avatar: null, refCode: '607-unc', featured: false,
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@607unc' }],
  },
  {
    slug: 'tweaker-geographic', name: 'Tweaker Geographic', tagline: '',
    channelId: 'UCsC8JMpIx8-AVrXrqROlqwQ',
    channelUrl: 'https://www.youtube.com/@tweaker_geo',
    avatar: null, refCode: 'tweaker-geographic', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@tweaker_geo' }],
  },
  {
    slug: 'ze-frank', name: 'Ze Frank', tagline: '',
    channelId: 'UCVpankR4HtoAVtYnFDUieYA',
    channelUrl: 'https://www.youtube.com/@zefrank',
    avatar: null, refCode: 'ze-frank', featured: false, categories: ['science', 'comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@zefrank' }],
  },
  {
    slug: 'casual-geographic', name: 'Casual Geographic', tagline: '',
    channelId: 'UC5Yo88QF-chdugJbAnB2tUw',
    channelUrl: 'https://www.youtube.com/@mndiaye_97',
    avatar: null, refCode: 'casual-geographic', featured: false, categories: ['science', 'comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@mndiaye_97' }],
  },
  {
    slug: 'ryan-george', name: 'Ryan George', tagline: '',
    channelId: 'UCh9IfI45mmk59eDvSWtuuhQ',
    channelUrl: 'https://www.youtube.com/@RyanGeorge',
    avatar: null, refCode: 'ryan-george', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@RyanGeorge' }],
  },
  {
    slug: 'almost-friday-tv', name: 'Almost Friday TV', tagline: '',
    channelId: 'UCCgK6peZI5-FKDCWzMIFk2A',
    channelUrl: 'https://www.youtube.com/@AlmostFridayTV',
    avatar: null, refCode: 'almost-friday-tv', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@AlmostFridayTV' }],
  },
  {
    slug: 'dont-tell-comedy', name: "Don't Tell Comedy", tagline: '',
    channelId: 'UC7MgijK9WL_EqCo1juUERwg',
    channelUrl: 'https://www.youtube.com/@donttellcomedy',
    avatar: null, refCode: 'dont-tell-comedy', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@donttellcomedy' }],
  },
  {
    slug: 'dry-bar-comedy', name: 'Dry Bar Comedy', tagline: '',
    channelId: 'UCvlVuntLjdURVD3b3Hx7kxw',
    channelUrl: 'https://www.youtube.com/@drybarcomedy',
    avatar: null, refCode: 'dry-bar-comedy', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@drybarcomedy' }],
  },
  {
    slug: 'kenny-vs-spenny', name: 'Kenny vs. Spenny', tagline: '',
    channelId: 'UCDbtWmkS6hyey4IBE1kaqrQ',
    channelUrl: 'https://www.youtube.com/@KennyHotz',
    avatar: null, refCode: 'kenny-vs-spenny', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@KennyHotz' }],
  },
  {
    slug: 'trailer-park-boys', name: 'Trailer Park Boys', tagline: '',
    channelId: 'UCvW9uSNy6Lytcnib1CdXrow',
    channelUrl: 'https://www.youtube.com/@trailerparkboys',
    avatar: null, refCode: 'trailer-park-boys', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@trailerparkboys' }],
  },
  {
    slug: 'kill-tony', name: 'Kill Tony', tagline: '',
    channelId: 'UCwzCMiicL-hBUzyjWiJaseg',
    channelUrl: 'https://www.youtube.com/@KillTony',
    avatar: null, refCode: 'kill-tony', featured: false, categories: ['comedy'],
    socials: [{ label: 'YouTube', url: 'https://www.youtube.com/@KillTony' }],
  },
];

export const getCreator = (slug) => CREATORS.find((c) => c.slug === slug) || null;
export const getFeaturedCreator = () =>
  CREATORS.find((c) => c.featured) || CREATORS[0] || null;
