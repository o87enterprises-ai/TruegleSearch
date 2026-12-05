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
  const send = (type, key, code) => {
    const e = new KeyboardEvent(type, { key, code: codeFor(key), bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { get: () => Number(code) });
    Object.defineProperty(e, 'which', { get: () => Number(code) });
    canvas.dispatchEvent(e);
  };
  document.querySelectorAll('button[data-key]').forEach((b) => {
    const { key, code } = b.dataset;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); send('keydown', key, code); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => b.addEventListener(t, () => send('keyup', key, code)));
  });

  // Landscape thumb sticks: the stick centres wherever the thumb lands and reads one axis only.
  const DEAD = 14; // px of travel before a key is pressed
  const MAX = 40; // beyond this the centre follows the thumb, so reversing stays quick
  document.querySelectorAll('.zone').forEach((zone) => {
    const d = zone.dataset;
    const x = d.axis === 'x';
    const ring = zone.querySelector('.ring');
    const knob = zone.querySelector('.knob');
    let id = null;
    let origin = 0;
    let held = 0; // -1, 0 or 1
    const key = (type, dir) => (dir < 0 ? send(type, d.neg, d.negCode) : send(type, d.pos, d.posCode));
    const hold = (dir) => {
      if (dir === held) return;
      if (held) key('keyup', held);
      if (dir) key('keydown', dir);
      held = dir;
    };
    const release = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      hold(0);
      ring.removeAttribute('style');
      knob.removeAttribute('style');
    };
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      zone.setPointerCapture(id);
      origin = x ? e.clientX : e.clientY;
      const r = zone.getBoundingClientRect();
      ring.style.left = `${e.clientX - r.left}px`;
      ring.style.top = `${e.clientY - r.top}px`;
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const at = x ? e.clientX : e.clientY;
      if (Math.abs(at - origin) > MAX) origin = at - Math.sign(at - origin) * MAX;
      const off = at - origin;
      knob.style.transform = `translate${x ? 'X' : 'Y'}(${off}px)`;
      hold(Math.abs(off) < DEAD ? 0 : Math.sign(off));
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => zone.addEventListener(t, release));
  });

  const engine = document.createElement('script');
  engine.src = 'engine.js';
  engine.onerror = () => fail('engine.js did not load');
  document.body.appendChild(engine);
})();
