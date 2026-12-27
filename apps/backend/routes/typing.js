/**
 * "Type from phone": relays keystrokes from a phone or computer to a TV.
 *
 *   GET  /api/type/:room          server-sent events, held open by the TV
 *   POST /api/type/:room  { blob } forwarded to that TV; 404 if none is listening
 *
 * The room id and the blob are both derived/encrypted on the two devices from a
 * code this server never sees, so it cannot read what is typed. Memory only:
 * nothing is stored. Assumes one backend instance (Render).
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { getClientIp } = require('../middleware/botDetection');

const router = express.Router();
const ROOM_RE = /^[A-Za-z0-9_-]{22}$/;
const BLOB_RE = /^[A-Za-z0-9_-]{1,4096}$/;
const MAX_ROOMS = 500;
const MAX_PER_IP = 5; // a household's TVs, not one script holding every room
const HEARTBEAT_MS = 25 * 1000;
const MAX_LIFE_MS = 30 * 60 * 1000;
const rooms = new Map(); // room id -> the TV's open response
const open = new Map(); // address -> streams it holds (memory only)

const limit = (max) => rateLimit({
  keyGenerator: (req) => getClientIp(req),
  windowMs: 60 * 1000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Slow down.' },
});

router.get('/:room', limit(30), (req, res) => {
  const { room } = req.params;
  if (!ROOM_RE.test(room)) return res.status(404).end();
  if (!rooms.has(room) && rooms.size >= MAX_ROOMS) return res.status(503).end();
  const ip = getClientIp(req);
  // A TV reconnecting to its own room is exempt; taking over another address's is not.
  if ((open.get(ip) || 0) >= MAX_PER_IP && rooms.get(room)?.ip !== ip) return res.status(429).end();
  open.set(ip, (open.get(ip) || 0) + 1);
  rooms.get(room)?.end(); // one TV per room; the newest wins

  // no-transform keeps compression() and proxies from buffering the stream.
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write(': ready\n\n');
  res.ip = ip;
  rooms.set(room, res);

  const beat = setInterval(() => res.write(': beat\n\n'), HEARTBEAT_MS);
  const life = setTimeout(() => res.end(), MAX_LIFE_MS);
  res.on('close', () => {
    if (open.get(ip) > 1) open.set(ip, open.get(ip) - 1); else open.delete(ip);
    clearInterval(beat);
    clearTimeout(life);
    if (rooms.get(room) === res) rooms.delete(room);
  });
});

router.post('/:room', limit(240), (req, res) => {
  res.set('Cache-Control', 'no-store');
  const blob = req.body && req.body.blob;
  if (typeof blob !== 'string' || !BLOB_RE.test(blob)) {
    return res.status(400).json({ error: 'Invalid payload.' });
  }
  const tv = ROOM_RE.test(req.params.room) && rooms.get(req.params.room);
  if (!tv || tv.writableEnded) return res.status(404).json({ error: 'No TV is listening for that code.' });
  tv.write(`data: ${blob}\n\n`);
  return res.status(204).end();
});

module.exports = router;
