// The sandbox every embed in the player runs under. Lives in its own module so
// the screen and the browse deck share ONE definition — a second copy is a
// second thing to forget when the rules change, and the rules here are the
// difference between a shared Truegle link being safe to open and not.
//
// NO POPUPS FROM A VIDEO (owner, 2026-12-31: "always keep users on our platform").
// With them allowed, a tap on a paused YouTube clip's title or logo opened YouTube.
// Leaving is only ever our own Open link button.
//
// `allow-same-origin` grants the frame ITS OWN origin (youtube-nocookie /
// player.vimeo / w.soundcloud / tiktok), never ours — the embeds need it for
// storage and won't play without it. What is deliberately withheld is
// `allow-top-navigation*`: that's the permission that lets an embed yank the
// whole tab somewhere else. Same lesson as the 2026-08-01 ad hijack — CSP does
// not stop top-navigation, only the sandbox does.
export const PLAYER_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation';

// ANY OTHER SITE'S PLAYER (kind 'embed' — found by the backend's
// EmbedDiscovery, owner 2026-10-08: "if there's a free embed code listed on a
// site I want Truegle to be able to play it, period"). A site we know nothing
// about gets less: no popups at all, which is how pop-under ads and "you won a
// prize" windows open. It can still play, go full screen and keep its storage.
export const OPEN_EMBED_SANDBOX = 'allow-scripts allow-same-origin allow-presentation';

// A POST, not a video: following a link somebody wrote in it is a deliberate choice.
const POST_SANDBOX = `${PLAYER_SANDBOX} allow-popups allow-popups-to-escape-sandbox`;
const POST_KINDS = ['twitter', 'truthsocial', 'reddit'];
export const isPost = (kind) => POST_KINDS.includes(kind);

export const sandboxFor = (kind) => (kind === 'embed' ? OPEN_EMBED_SANDBOX : isPost(kind) ? POST_SANDBOX : PLAYER_SANDBOX);

export default PLAYER_SANDBOX;
