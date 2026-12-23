// Bakes bridges and streets of the bundled cities from OpenStreetMap: node tools/build_bridges.mjs
import { gzipSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
import { LOCATIONS } from '../js/locations.js';
import { cityAround } from '../js/city-worker.js';

await Promise.all(LOCATIONS.filter(l => l.city).map(async l => {
  const { bridges } = await cityAround({ lat0: l.lat, lon0: l.lon, reach: 7, cap: 1 });
  const out = bridges.map(b => ({ kind: b.kind, line: b.line.map(p => p.map(v => +v.toFixed(4))) })), text = JSON.stringify(out);
  await writeFile(new URL(`../assets/loc/${l.id}-bridges.json`, import.meta.url), text);
  const { streets } = await cityAround({ lat0: l.lat, lon0: l.lon, reach: 5, cap: 1 }), zip = gzipSync(new Uint8Array(streets.buffer), { level: 9 });
  await writeFile(new URL(`../assets/loc/${l.id}-streets.bin`, import.meta.url), zip);
  console.log(l.id, out.length, 'bridges', text.length >> 10, 'KB; streets', streets.length >> 1, 'points', zip.length >> 10, 'KB');
}));
