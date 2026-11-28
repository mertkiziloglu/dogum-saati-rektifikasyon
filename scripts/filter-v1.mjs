// Prepares a real-data file for the pre-registered v1 test.
//   node scripts/filter-v1.mjs data/real/v1.json data/real/v1-only.json
// Model v2 added two event types (money_gain, debt) that v1 does not know.
// This drops those events, then drops people left with fewer than 3 events,
// and reports how many were removed. Run the v1 evaluation on the output
// from a checkout of the prereg-v1 tag.
import { readFileSync, writeFileSync } from 'node:fs';

const V1_TYPES = new Set([
  'marriage', 'separation', 'career_up', 'career_down', 'relocation',
  'parent_death', 'child_birth', 'accident', 'education', 'legal',
]);

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node scripts/filter-v1.mjs in.json out.json');
const data = JSON.parse(readFileSync(src, 'utf8'));
let droppedEvents = 0;
const people = [];
const droppedPeople = [];
for (const p of data.people) {
  const events = p.events.filter((e) => V1_TYPES.has(e.type));
  droppedEvents += p.events.length - events.length;
  if (events.length >= 3) people.push({ ...p, events });
  else droppedPeople.push(p.id);
}
writeFileSync(out, JSON.stringify({ ...data, people }, null, 2));
console.log(`${people.length} kişi kaldı · ${droppedEvents} v2 olayı çıkarıldı · 3'ten az olayla kalan kişiler: ${droppedPeople.join(', ') || 'yok'}`);
