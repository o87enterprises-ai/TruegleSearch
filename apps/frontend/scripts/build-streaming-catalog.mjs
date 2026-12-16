// Refreshes the show list behind Tube's Streaming chip from each service's own
// public show index. Run: node scripts/build-streaming-catalog.mjs
import { writeFileSync } from 'node:fs';

const SOURCES = [
  { id: 'adultswim', index: 'https://www.adultswim.com/videos', link: /href="(\/videos\/([a-z0-9-]+))\/?"/g },
  { id: 'pbs', index: 'https://www.pbs.org/shows/', link: /href="(\/show\/([a-z0-9-]+)\/?)"/g },
];

const titleOf = (slug) => slug.split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' ');

const shows = [];
for (const { id, index, link } of SOURCES) {
  const html = await (await fetch(index)).text();
  const found = new Map([...html.matchAll(link)].map((m) => [m[2], new URL(m[1], index).href]));
  if (!found.size) throw new Error(`${id}: no shows found, page layout changed`);
  console.log(id, found.size);
  for (const [slug, url] of found) shows.push({ service: id, title: titleOf(slug), url });
}
shows.sort((a, b) => a.title.localeCompare(b.title));
writeFileSync(new URL('../src/data/streamingShows.json', import.meta.url), `${JSON.stringify(shows)}\n`);
