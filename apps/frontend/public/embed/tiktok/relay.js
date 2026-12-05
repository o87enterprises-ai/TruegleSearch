// WHY THIS PAGE EXISTS (2026-12-05): TikTok's player refuses to run when the page
// that frames it is https://localhost — which is what the Android app is (Capacitor
// androidScheme=https). Measured in headless Chromium: player/v1 AND the older
// embed/v2 card both answer onPlayerError 2001 "Unable to load player" from that
// origin, and both play from a real domain. So the app frames THIS page (a real
// domain, truegle.info) and this page frames TikTok.
//
// All it does is pass TikTok's own messages up, and the player's commands (play,
// pause, mute, seekTo) down. It adds nothing, stores nothing and talks to nobody
// else. The website never uses it: there TikTok is framed directly.
(function () {
  'use strict';
  var TIKTOK = 'https://www.tiktok.com';
  // Who may frame this page and give it commands: the app, or the site itself.
  var PARENTS = ['https://localhost', 'https://truegle.info', 'https://www.truegle.info'];

  var q = new URLSearchParams(location.search);
  var id = q.get('id') || '';
  if (!/^\d{5,25}$/.test(id)) return; // no id, or not a TikTok id: frame nothing

  // The page that framed us (Chromium/WebView list it; without it we send nothing up).
  var ancestors = location.ancestorOrigins;
  var parentOrigin = ancestors && ancestors.length ? ancestors[0] : '';
  if (PARENTS.indexOf(parentOrigin) === -1) return;

  var card = q.get('card') === '1';
  var frame = document.createElement('iframe');
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.title = 'TikTok';
  frame.src = card
    ? TIKTOK + '/embed/v2/' + id
    : TIKTOK + '/player/v1/' + id + '?autoplay=1&rel=0&native_context_menu=0';
  document.body.appendChild(frame);

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object' || d['x-tiktok-player'] !== true) return;
    if (e.source === frame.contentWindow && e.origin === TIKTOK) {
      window.parent.postMessage(d, parentOrigin);        // TikTok -> the player
    } else if (e.source === window.parent && e.origin === parentOrigin) {
      frame.contentWindow.postMessage(d, TIKTOK);        // the player -> TikTok
    }
  });
})();
