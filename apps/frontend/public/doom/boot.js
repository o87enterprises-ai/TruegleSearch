// Starts the Doom engine (engine.js, PrBoom+ via Dwasm) with the Freedoom Phase 1 data.
// A separate file because the site's CSP forbids inline scripts.
(() => {
  const canvas = document.getElementById('canvas');
  const status = document.getElementById('status');
  const fail = (why) => { status.style.display = 'flex'; status.textContent = `Could not start the game: ${why}`; };

  // The game data is split in two because Cloudflare Pages refuses files over 25 MiB.
  const parts = Promise.all(['freedoom1.wad.part1', 'freedoom1.wad.part2'].map((name) =>
    fetch(name).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${name} ${r.status}`))))));

  window.Module = {
    canvas,
    arguments: ['-iwad', 'freedoom1.wad'],
    print: (...a) => console.log(...a),
    printErr: (...a) => console.warn(...a),
    setStatus: () => {},
    // Callbacks the engine calls into.
    hideConsole: () => { status.style.display = 'none'; canvas.focus(); },
    showConsole: () => {},
    winResized: () => {},
    captureMouse: () => {}, // click the game to lock the mouse instead (below)
    softExit: () => window.location.reload(),
    preRun: [() => {
      const M = window.Module;
      M.addRunDependency('wad');
      parts.then(([a, b]) => {
        const wad = new Uint8Array(a.byteLength + b.byteLength);
        wad.set(new Uint8Array(a), 0);
        wad.set(new Uint8Array(b), a.byteLength);
        M.FS.writeFile('/freedoom1.wad', wad);
        M.removeRunDependency('wad');
      }).catch((e) => fail(e.message));
    }],
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('click', () => {
    canvas.focus();
    if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.();
  });

  // Touch buttons send the same key events a keyboard would.
  // SDL reads the physical `code` as well as the key.
  // This build moves with W/S and strafes with A/D (arrows only turn), so the pad sends those.
  const CODES = { ' ': 'Space', Control: 'ControlLeft' };
  const codeFor = (key) => CODES[key] || (/^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : key);
  const send = (type, b) => {
    const { key } = b.dataset;
    const e = new KeyboardEvent(type, { key, code: codeFor(key), bubbles: true, cancelable: true });
    const code = Number(b.dataset.code);
    Object.defineProperty(e, 'keyCode', { get: () => code });
    Object.defineProperty(e, 'which', { get: () => code });
    canvas.dispatchEvent(e);
  };
  document.querySelectorAll('button[data-key]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); send('keydown', b); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => b.addEventListener(t, () => send('keyup', b)));
  });

  const engine = document.createElement('script');
  engine.src = 'engine.js';
  engine.onerror = () => fail('engine.js did not load');
  document.body.appendChild(engine);
})();
