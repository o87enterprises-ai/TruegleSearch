// "Type from phone": what the TV and the sending device share. The 8-character
// code never leaves the two devices; the server sees only a room id and
// ciphertext, both derived from it here. See routes/typing.js in the backend.

export const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Cleans what somebody typed; returns '' unless it is a whole code. */
export function normalizeCode(raw) {
  const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 && [...c].every((ch) => ALPHABET.includes(ch)) ? c : '';
}

const toB64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// The room id is slow to derive on purpose, like the key: a fast hash of an
// 8-character code could be reversed by trying them all.
export async function deriveRoom(code) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('truegle-tv-type'), iterations: 200000 }, base, 384,
  ));
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { room: toB64(bits.slice(0, 16)), key };
}

export async function seal(key, message) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(message)),
  ));
  const out = new Uint8Array(iv.length + data.length);
  out.set(iv);
  out.set(data, iv.length);
  return toB64(out);
}

/** Returns the message, or null for anything not sealed with this key. */
export async function open(key, blob) {
  try {
    const bytes = fromB64(blob);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

const TEXT_TYPES = ['text', 'search', 'email', 'url', 'password', 'tel', ''];

export function isTextField(el) {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && TEXT_TYPES.includes(el.getAttribute('type') || '');
}

/** Sets a field's value the way typing would, so React notices. */
export function fillField(el, text) {
  const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
  set.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function submitField(el) {
  if (el.form) { el.form.requestSubmit(); return; }
  const enter = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent('keydown', enter));
  el.dispatchEvent(new KeyboardEvent('keyup', enter));
}
