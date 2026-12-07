import source from '../content/survival-encyclopedia.md?raw';
import {
  zonesFor, YIELD_PRESETS, DENSITIES, estimateCasualties, formatDistance, formatYield, roundPeople,
} from '../components/map/nuke/nukeModel';

// The Survivor's Encyclopedia, parsed once at module load.
//
// This module is the ONLY thing that knows the file's shape, and it is lazy —
// nothing here is in the main bundle. Somebody who mistypes a URL, reads "404"
// and leaves downloads none of it.
//
// The point of the whole feature: a search engine that is worth something when
// the search engine cannot be reached. That is why `toDocument()` exists and
// why it inlines everything — a file on the reader's disk survives cache
// eviction, "clear browsing data", a flat battery on the router, and this site
// going away entirely. A service-worker cache survives none of those.

// ── THE NUCLEAR PART'S NUMBERS COME FROM THE MAP'S OWN MODEL ───────────────
//
// Part IX (Surviving a Nuclear Detonation) holds tables of distances and casualty estimates.
// They are written in the markdown as {{nuke:...}} markers and expanded HERE from
// components/map/nuke/nukeModel.js — the same module that draws the rings on every Truegle
// map. A ring and the book therefore cannot disagree, and a correction to the model
// corrects the guide, the PDF and the saved offline copy in one place.
//
// The expansion happens in strip(), before parsing, so BOOK, RAW, the saved HTML file, the
// plain-text export and the PDF all see ordinary markdown tables. Only the diagram stays a
// marker (it becomes an inline SVG in blocks(), and is dropped from the plain-text copy).
export const NUKE_MAP_ENTRY = 'the-blast-map-see-it-where-you-are';
const NUKE_DIAGRAM = '{{nuke:diagram}}';

const both = (km) => `${formatDistance(km, 'km')} (${formatDistance(km, 'mi')})`;
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');

const NUKE_TABLES = {
  // One-megaton air burst, nearest zone first.
  zones: () => table(
    ['Zone', 'Overpressure', 'Distance from ground zero', 'What happens', 'Odds of living through the blast'],
    [...zonesFor({ kt: 1000, burst: 'air' })].reverse().map((z) => [z.name, z.gauge, both(z.radiusKm), z.summary, z.odds]),
  ),
  yields: () => table(
    ['Bomb', 'Fireball', 'Severe (20 psi)', 'Collapse (5 psi)', 'Windows (1 psi)', 'Flash burns'],
    YIELD_PRESETS.map((p) => {
      const z = Object.fromEntries(zonesFor({ kt: p.kt, burst: 'air' }).map((x) => [x.id, x.radiusKm]));
      return [`${formatYield(p.kt)}: ${p.name}`, both(z.fireball), both(z.heavy), both(z.moderate), both(z.light), both(z.burn)];
    }),
  ),
  casualties: () => table(
    ['Place', 'People per km²', '15 kt killed', '300 kt killed', '1 Mt killed', '1 Mt injured', '1 Mt in the zones'],
    DENSITIES.map((d) => {
      const at = (kt) => estimateCasualties({ kt, burst: 'air', perKm2: d.perKm2 });
      return [`${d.label} (${d.note})`, d.perKm2.toLocaleString('en-US'), roundPeople(at(15).killed), roundPeople(at(300).killed), roundPeople(at(1000).killed), roundPeople(at(1000).injured), roundPeople(at(1000).exposed)];
    }),
  ),
};

const expandNuke = (md) => md.replace(/^\{\{nuke:(zones|yields|casualties)\}\}\s*$/gm, (_, k) => NUKE_TABLES[k]());

/** The zones of a one-megaton air burst, to scale, as inline SVG: no script, no font file,
 *  no link — it must survive in the saved offline copy exactly as it appears on screen. */
function nukeDiagramHtml() {
  const zones = zonesFor({ kt: 1000, burst: 'air' });
  const by = Object.fromEntries(zones.map((z) => [z.id, z]));
  const R = 112; // px for the outermost ring
  const k = R / by.light.radiusKm;
  const cx = 125; const cy = 125;
  const drawn = ['light', 'burn', 'moderate', 'heavy', 'fireball'];
  const circles = drawn.map((id) => {
    const z = by[id];
    return `<circle cx="${cx}" cy="${cy}" r="${(z.radiusKm * k).toFixed(1)}" fill="${z.fill ? z.colour : 'none'}" fill-opacity="${Math.min(1, z.fill * 1.6 + 0.04)}" stroke="${z.colour}" stroke-width="2"${z.dashed ? ' stroke-dasharray="5 4"' : ''}/>`;
  }).join('');
  const rows = [...drawn].reverse().map((id, i) => {
    const z = by[id];
    const y = 40 + i * 38;
    return `<rect x="262" y="${y - 11}" width="14" height="14" rx="3" fill="${z.fill ? z.colour : 'none'}" fill-opacity="${Math.min(1, z.fill * 1.6 + 0.1)}" stroke="${z.colour}" stroke-width="2"${z.dashed ? ' stroke-dasharray="3 2"' : ''}/>`
      + `<text x="284" y="${y}" font-size="13" font-weight="700" fill="currentColor">${esc(z.name)}</text>`
      + `<text x="284" y="${y + 15}" font-size="11" fill="currentColor" fill-opacity="0.7">${esc(z.gauge)} · ${esc(both(z.radiusKm))}</text>`;
  }).join('');
  return `<figure class="nuke-fig"><svg viewBox="0 0 470 250" role="img" aria-labelledby="nukeT" style="width:100%;max-width:34rem;height:auto;display:block">`
    + '<title id="nukeT">Damage zones of a one-megaton air burst, drawn to scale around ground zero</title>'
    + `${circles}<circle cx="${cx}" cy="${cy}" r="2.5" fill="currentColor"/>${rows}</svg>`
    + '<figcaption style="font-size:.85em;opacity:.7">A one-megaton air burst, drawn to scale. The centre is ground zero. The dashed ring (flash burns) overlaps the others. On the Truegle map, switch on Layers → Nuke radius to put these rings on your own street.</figcaption></figure>';
}

const LETTER = /^### (.+)$/;
const ENTRY = /^#### (.+)$/;

// The file opens with an HTML comment documenting its own structure. Strip it
// before parsing so the convention note never leaks into the intro or into the
// copy the reader saves.
// Line endings are normalised first: with Windows (CRLF) endings the heading patterns below
// never match ("." does not match "\r"), which parses the whole book to 0 entries.
const strip = (md) => expandNuke(md.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->\n*/g, ''));

function parse(md) {
  const letters = [];
  const entries = [];
  const intro = [];
  let letter = null;
  let entry = null;
  let title = '';
  let outro = [];

  for (const raw of strip(md).split('\n')) {
    if (raw.startsWith('# ')) { title = raw.slice(2).trim(); continue; }
    const l = raw.match(LETTER);
    if (l) {
      // "### A" is a letter; "### II | Food Production" is a numbered section whose
      // label is the part before the bar and whose heading text is the rest.
      const [label, ...rest] = l[1].trim().split(/\s+\|\s+/);
      letter = { letter: label.trim(), title: rest.join(' | ').trim(), entries: [] };
      letters.push(letter);
      entry = null;
      continue;
    }
    const e = raw.match(ENTRY);
    if (e) {
      // A heading can carry its article on the same line, after an en dash:
      //
      //   #### Pemmican – Ultimate survival food: dried lean meat...
      //   #### Acorn Flour – See *Foraging & Wild Foods*
      //
      // Both are split here. Without the split the first became a
      // three-hundred-character TITLE with an empty body, which read in the
      // index as a wall of prose where a name should be — and the second is a
      // cross-reference rather than an article, marked so the index can be
      // honest about how many things actually tell you how to do something.
      const label = e[1].trim();
      const split = /^(.+?)\s+[\u2013\u2014-]\s+(.+)$/.exec(label);
      const name = (split ? split[1] : label).trim();
      const rest = split ? split[2].trim() : '';
      const see = /^See\s+(.+)$/.exec(rest);
      entry = {
        id: slug(name),
        title: name,
        seeAlso: see ? see[1].trim() : null,
        letter: letter?.letter || '?',
        lines: rest ? [rest] : [],
      };
      (letter?.entries || []).push(entry);
      entries.push(entry);
      continue;
    }
    if (entry) entry.lines.push(raw);
    else if (letters.length) outro.push(raw);
    else intro.push(raw);
  }

  for (const en of entries) en.body = trim(en.lines).join('\n');
  return {
    title: title || "The Survivor's Encyclopedia",
    intro: trim(intro).join('\n'),
    outro: trim(outro).join('\n'),
    letters: letters.filter((x) => x.entries.length),
    entries,
  };
}

const trim = (lines) => {
  const out = [...lines];
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.filter((l) => l.trim() !== '---');
};

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const BOOK = parse(source);
export const RAW = strip(source).trim();

/**
 * Search titles and bodies. Title hits rank first, because somebody looking up
 * "water filter" while their water is bad wants the article, not the six other
 * entries that mention filtering water in passing.
 */
export function search(q) {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [];
  const hits = [];
  for (const e of BOOK.entries) {
    const t = e.title.toLowerCase().indexOf(needle);
    const b = e.body.toLowerCase().indexOf(needle);
    if (t < 0 && b < 0) continue;
    hits.push({ entry: e, rank: t >= 0 ? t : 1000 + b, where: t >= 0 ? 'title' : 'body' });
  }
  return hits.sort((a, b) => a.rank - b.rank).slice(0, 40).map((h) => h.entry);
}

// ── the offline copy ───────────────────────────────────────────────────────

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/** Inline markdown → HTML. Bold, italic, and nothing else, because nothing
 *  else appears in the source and a general parser is a general liability. */
export function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

/** Block markdown → HTML, for one entry body. */
export function blocks(md) {
  const out = [];
  let list = null;
  let table = null; // rows of cells, while inside a | table |
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const closeTable = () => {
    if (!table) return;
    const [head, ...rows] = table;
    out.push('<div class="tbl"><table>'
      + `<thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>`
      + `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody>`
      + '</table></div>');
    table = null;
  };
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (line === NUKE_DIAGRAM) { closeList(); closeTable(); out.push(nukeDiagramHtml()); continue; }
    if (line.startsWith('|')) {
      closeList();
      // The |---|---| line only marks the header; it is not a row.
      if (/^\|[\s:|-]+\|?$/.test(line) && /-/.test(line)) continue;
      const cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      (table ||= []).push(cells);
      continue;
    }
    closeTable();
    if (!line) { closeList(); continue; }
    const ol = /^(\d+)\.\s+(.*)$/.exec(line);
    const ul = /^-\s+(.*)$/.exec(line);
    if (ol) {
      if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
      // value= keeps the number when a nested bullet list interrupts the steps.
      out.push(`<li value="${ol[1]}">${inline(ol[2])}</li>`);
    } else if (ul) {
      if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
      out.push(`<li>${inline(ul[1])}</li>`);
    } else {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  closeTable();
  return out.join('\n');
}

/**
 * The whole book as ONE self-contained HTML file: no scripts, no fonts, no
 * images, no links off the page. Open it from a memory stick on a laptop that
 * has never seen a network and it works, which is the only definition of
 * "offline" that means anything on the day you need it.
 */
export function toDocument() {
  const nav = BOOK.letters
    .map((l) => `<a href="#L${l.letter}">${esc(l.letter)}</a>`)
    .join('');
  const body = BOOK.letters.map((l) => `
<section><h2 id="L${esc(l.letter)}">${esc(l.letter)}${l.title ? ` — ${esc(l.title)}` : ''}</h2>
${l.entries.map((e) => `<article><h3 id="${e.id}">${esc(e.title)}</h3>\n${blocks(e.body)}</article>`).join('\n')}
</section>`).join('\n');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(BOOK.title)}</title>
<style>
  :root { color-scheme: light dark; --bg:#fff; --fg:#111; --dim:#555; --rule:#d4d4d4; --accent:#0b6b52; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0d0f12; --fg:#e8e6e3; --dim:#9aa0a6; --rule:#2a2f36; --accent:#5ee2b0; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.6 Georgia,'Times New Roman',serif; }
  .wrap { max-width: 46rem; margin: 0 auto; padding: 2rem 1.25rem 6rem; }
  h1 { font-size:1.9rem; line-height:1.2; margin:0 0 .25rem; }
  .sub { color:var(--dim); font-style:italic; margin:0 0 1.5rem; }
  nav { position:sticky; top:0; background:var(--bg); border-bottom:1px solid var(--rule);
        padding:.6rem 0; margin-bottom:1.5rem; display:flex; flex-wrap:wrap; gap:.15rem; }
  nav a { display:inline-block; min-width:1.6rem; text-align:center; padding:.2rem .1rem;
          color:var(--accent); text-decoration:none; font-family:ui-monospace,monospace; font-weight:700; }
  h2 { font-family:ui-monospace,monospace; font-size:1.5rem; color:var(--accent);
       border-bottom:2px solid var(--rule); padding-bottom:.2rem; margin:2.5rem 0 1rem; }
  h3 { font-size:1.1rem; margin:1.6rem 0 .4rem; }
  article { margin-bottom:1.2rem; }
  p { margin:.5rem 0; }
  ol,ul { margin:.5rem 0; padding-left:1.5rem; }
  li { margin:.3rem 0; }
  .tbl { overflow-x:auto; margin:.8rem 0; }
  table { border-collapse:collapse; font-size:.9rem; min-width:100%; }
  th, td { border:1px solid var(--rule); padding:.35rem .55rem; text-align:left; vertical-align:top; }
  th { background:rgba(127,127,127,.12); }
  footer { margin-top:3rem; padding-top:1rem; border-top:1px solid var(--rule);
           color:var(--dim); font-style:italic; }
  @media print { nav { display:none; } body { font-size:11pt; } article { break-inside:avoid; } }
</style></head>
<body><div class="wrap">
<h1>${esc(BOOK.title)}</h1>
<p class="sub">A comprehensive guide to post-apocalyptic, off-grid and pioneer survival. Saved from Truegle. This file needs no network — keep a copy somewhere that does not depend on one.</p>
<nav>${nav}</nav>
${body}
<footer>${blocks(BOOK.outro)}</footer>
</div></body></html>`;
}

/** The whole book as plain text: no markup characters, opens in any notes app. */
export function toPlainText() {
  return RAW
    .replace(/^\{\{nuke:diagram\}\}\s*$/gm, '')                         // the drawing has no text form
    .replace(/^\|[\s:|-]+\|\s*$/gm, '')                       // table header rules
    .replace(/^\|(.*)\|\s*$/gm, (_, row) => row.split('|').map((c) => c.trim()).join('  |  '))
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\r?\n/g, '\r\n');
}

/**
 * "Save as PDF": opens the book in a hidden frame and calls the browser's print
 * dialog, where the reader picks "Save as PDF". No library, no network, works offline.
 */
// The Android app's WebView can neither print nor follow a blob download link, so inside the
// app both go through the native TruegleSave plugin (system print dialog / "Save to…" picker).
const nativeSave = () => (window.Capacitor?.isNativePlatform?.() ? window.Capacitor?.Plugins?.TruegleSave : null);

export async function printAsPdf() {
  const n = nativeSave();
  if (n) { await n.printHtml({ html: toDocument(), name: 'survivors-encyclopedia' }); return true; }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.srcdoc = toDocument();
  frame.onload = () => {
    try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { /* blocked */ }
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
  return true;
}

/** Hand the reader a file. Blob + object URL, revoked after the click so a
 *  long session cannot leak a copy of the book per save. */
export async function download(name, text, type) {
  const n = nativeSave();
  if (n) {
    const r = await n.saveText({ name, mime: String(type).split(';')[0], text });
    return !!r?.saved; // false = the user closed the picker without choosing a place
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
