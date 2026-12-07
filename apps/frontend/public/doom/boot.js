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

  // Landscape thumb sticks, console style. Each stick centres wherever the thumb lands.
  //   Left  (#move): up/down = walk forward/back (W/S), left/right = strafe (A/D).
  //   Right (#look): left/right = turn (arrows). Doom has no vertical look, so up/down does nothing.
  const DEAD = 14; // px of travel before a key is pressed
  const MAX = 40; // beyond this the centre follows the thumb, so reversing stays quick
  const KEYS = {
    move: { x: [['a', 65], ['d', 68]], y: [['w', 87], ['s', 83]] },
    look: { x: [['ArrowLeft', 37], ['ArrowRight', 39]] },
  };
  document.querySelectorAll('.zone').forEach((zone) => {
    const map = KEYS[zone.id];
    const ring = zone.querySelector('.ring');
    const knob = zone.querySelector('.knob');
    let id = null;
    let ox = 0;
    let oy = 0;
    const held = { x: 0, y: 0 }; // -1, 0 or 1 per axis
    const hold = (axis, dir) => {
      const k = map[axis];
      if (!k || dir === held[axis]) return;
      if (held[axis]) send('keyup', ...k[held[axis] < 0 ? 0 : 1]);
      if (dir) send('keydown', ...k[dir < 0 ? 0 : 1]);
      held[axis] = dir;
    };
    const release = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      hold('x', 0);
      hold('y', 0);
      ring.removeAttribute('style');
      knob.removeAttribute('style');
    };
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      zone.setPointerCapture(id);
      ox = e.clientX;
      oy = e.clientY;
      const r = zone.getBoundingClientRect();
      ring.style.left = `${e.clientX - r.left}px`;
      ring.style.top = `${e.clientY - r.top}px`;
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - ox;
      let dy = e.clientY - oy;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX) {
        // drag the centre along so the stick never saturates far from the thumb
        ox += (dx / dist) * (dist - MAX);
        oy += (dy / dist) * (dist - MAX);
        dx = e.clientX - ox;
        dy = e.clientY - oy;
      }
      knob.style.transform = `translate(${map.x ? dx : 0}px, ${map.y ? dy : 0}px)`;
      hold('x', Math.abs(dx) < DEAD ? 0 : Math.sign(dx));
      hold('y', Math.abs(dy) < DEAD ? 0 : Math.sign(dy));
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => zone.addEventListener(t, release));
  });

  const engine = document.createElement('script');
  engine.src = 'engine.js';
  engine.onerror = () => fail('engine.js did not load');
  document.body.appendChild(engine);
})();
