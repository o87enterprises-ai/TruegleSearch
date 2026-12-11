// PER-PLATFORM PLAYER SKIN (owner, 2026-12-11): the player keeps one layout and
// one set of controls for every platform, but dresses in that platform's
// colours and carries a small glyph in its top-left corner so you can tell at
// a glance what is playing. `accent` feeds the same prop the transport, seek
// bar and lists already take, so nothing else needs to know about themes.
//
// Glyphs are simple geometric marks drawn here, not the platforms' logos.
import React from 'react';

const svg = (children) => (props) => (
  <svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor" aria-hidden="true" {...props}>{children}</svg>
);

const GLYPHS = {
  youtube: svg(<path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z" />),
  vimeo: svg(<path d="M3 6.500h3.300l2.700 8.200 2.800-8.200H15L10.500 19H7.700z" />),
  dailymotion: svg(<path d="M13.500 4v6.300C12.800 9.500 11.800 9 10.600 9 7.900 9 6 11.100 6 13.900c0 2.800 1.900 4.900 4.600 4.900 1.200 0 2.200-.5 2.900-1.300V18.500H17V4h-3.500zm-2.300 12c-1.200 0-2-.9-2-2.100s.8-2.100 2-2.100 2 .9 2 2.100-.8 2.100-2 2.100z" />),
  rumble: svg(<path d="M5 19V5h7.200c2.900 0 4.800 1.600 4.800 4.100 0 1.800-1 3.100-2.700 3.700L18 19h-3.400l-3.100-5.600H8.200V19H5zm3.200-8.500h3.600c1 0 1.600-.5 1.600-1.400s-.6-1.400-1.600-1.400H8.200v2.800z" />),
  odysee: svg(<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 3.500a1.800 1.800 0 1 1 0 3.600 1.800 1.800 0 0 1 0-3.600zM7.500 15.800c.2-2.200 2-3.600 4.500-3.600s4.300 1.400 4.500 3.600c-1.200 1.100-2.700 1.700-4.500 1.700s-3.300-.6-4.500-1.700z" />),
  tiktok: svg(<path d="M16.600 3c.3 2.300 1.700 3.800 3.900 3.900v3.100c-1.400.1-2.700-.3-3.900-1.100v6.200c0 5.200-5.600 6.800-8.300 3.600-1.800-2.200-.9-6.100 2.400-6.800.6-.1 1.200-.1 1.800 0v3.300c-1.300-.4-2.300.3-2.500 1.200-.2 1.800 1.800 2.700 2.900 1.500.3-.3.400-.7.400-1.200V3h3.300z" />),
  twitter: svg(<path d="M17.800 3h3.100l-6.800 7.700L22 21h-6.200l-4.900-6.300L5.300 21H2.200l7.300-8.200L2 3h6.300l4.400 5.800L17.800 3zm-1.100 16.200h1.700L7.400 4.700H5.600l11.100 14.500z" />),
  reddit: svg(<path d="M22 12.100c0-1.200-1-2.100-2.100-2.100-.6 0-1.100.2-1.500.6-1.500-1-3.500-1.700-5.700-1.800l1-4.500 3.200.7c0 .9.800 1.600 1.700 1.600.9 0 1.700-.8 1.700-1.700S19.500 3.200 18.600 3.200c-.7 0-1.200.4-1.500.9l-3.600-.8c-.2 0-.4.100-.4.300l-1.100 5.100c-2.300.1-4.300.7-5.800 1.800-.4-.4-.9-.6-1.500-.6C3.600 10 2.600 11 2.600 12.100c0 .8.500 1.500 1.200 1.900v.6c0 3 3.500 5.400 7.800 5.400s7.800-2.400 7.800-5.400V14c.700-.4 1.200-1.100 1.200-1.900zM8 13.700c0-.8.700-1.500 1.500-1.500s1.500.7 1.500 1.500-.7 1.500-1.500 1.500S8 14.500 8 13.700zm7.800 3.700c-.9.9-2.200 1.200-3.800 1.200s-2.900-.3-3.800-1.200c-.1-.1-.1-.3 0-.4s.3-.1.400 0c.700.7 1.800 1 3.400 1s2.700-.3 3.400-1c.1-.1.300-.1.400 0s.1.300 0 .4zm-.3-2.200c-.8 0-1.500-.7-1.500-1.500s.7-1.500 1.500-1.500 1.500.7 1.500 1.500-.7 1.500-1.500 1.500z" />),
  truthsocial: svg(<path d="M4 4h16v4.200h-5.900V20H9.900V8.200H4V4z" />),
  soundcloud: svg(<path d="M3 14.500v3m2.500-4.500v6m2.500-8v8m2.500-9v9M13 10v9h6.500a3.500 3.500 0 0 0 .5-6.900A5.500 5.500 0 0 0 13 10z" stroke="currentColor" strokeWidth="1.400" strokeLinecap="round" />),
  audio: svg(<path d="M9 18V6l11-2v12m-11 2a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" />),
  video: svg(<path d="M4 6h11a1 1 0 0 1 1 1v3.500l5-3v9l-5-3V17a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z" />),
  embed: svg(<path d="M9 7l-5 5 5 5m6-10l5 5-5 5M13.500 5l-3 14" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />),
};

// accent: seek bar / pills / sliders; bg: the frame behind the controls;
// ink: the glyph on the accent chip (black where the accent is light).
export const PLATFORM_THEMES = {
  youtube:     { label: 'YouTube',      accent: '#ff2d2d', bg: '#140606', ink: '#fff' },
  vimeo:       { label: 'Vimeo',        accent: '#1ab7ea', bg: '#04131a', ink: '#04131a' },
  dailymotion: { label: 'Dailymotion',  accent: '#2f8cff', bg: '#050e1c', ink: '#fff' },
  rumble:      { label: 'Rumble',       accent: '#85c742', bg: '#0b1305', ink: '#0b1305' },
  odysee:      { label: 'Odysee',       accent: '#ef1970', bg: '#17050e', ink: '#fff' },
  tiktok:      { label: 'TikTok',       accent: '#fe2c55', bg: '#05100f', ink: '#fff', edge: '#25f4ee' },
  twitter:     { label: 'X',            accent: '#e7e9ea', bg: '#0a0a0b', ink: '#0a0a0b' },
  reddit:      { label: 'Reddit',       accent: '#ff4500', bg: '#160803', ink: '#fff' },
  truthsocial: { label: 'Truth Social', accent: '#6f63ff', bg: '#0b0a1a', ink: '#fff' },
  soundcloud:  { label: 'SoundCloud',   accent: '#ff5500', bg: '#160a03', ink: '#fff' },
  audio:       { label: 'Audio',        accent: '#f59e0b', bg: '#120d03', ink: '#120d03' },
  video:       { label: 'Video',        accent: '#a78bfa', bg: '#0b0814', ink: '#0b0814' },
  embed:       { label: 'Web embed',    accent: '#14b8a6', bg: '#04120f', ink: '#04120f' },
};

/** The theme for a playing item's kind, or null (no skin — the host accent). */
export const themeFor = (kind) => PLATFORM_THEMES[kind === 'file' ? 'video' : kind] || null;

/** The corner chip: platform glyph on its accent colour. Never takes touches. */
export function PlatformBadge({ kind, size = 28, className = '', style }) {
  const theme = themeFor(kind);
  if (!theme) return null;
  const Glyph = GLYPHS[kind === 'file' ? 'video' : kind];
  if (!Glyph) return null;
  return (
    <span
      data-platform-badge={kind}
      title={theme.label}
      role="img"
      aria-label={`Playing from ${theme.label}`}
      className={`pointer-events-none flex items-center justify-center rounded-lg shadow-lg ${className}`}
      style={{
        width: size, height: size, padding: Math.round(size * 0.2),
        background: theme.accent, color: theme.ink,
        boxShadow: `0 0 0 1.5px ${theme.edge || 'rgba(255,255,255,0.18)'}, 0 2px 8px rgba(0,0,0,.5)`,
        ...style,
      }}
    >
      <Glyph />
    </span>
  );
}
