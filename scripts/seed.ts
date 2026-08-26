/**
 * Seed a plausible campus.
 *
 * The shape of this data is the launch strategy in miniature (DESIGN 18): a
 * campus lost-and-found already holds dozens of unclaimed items, so loser-side
 * inventory can exist before a single external finder participates. Most rows
 * below are therefore handed-in sightings, as if someone photographed the
 * library bin on day one.
 *
 * Photos are generated SVG placeholders. They are obviously not real
 * photographs and are not meant to be — with no vision model configured the
 * descriptions here are the ground truth anyway.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ai } from '../lib/ai';
import { id, migrate, query, vec } from '../lib/db';
import { riskLevel } from '../lib/policy';
import { assertServerNotRunning } from '../lib/db/guard';

const UPLOADS = path.join(process.cwd(), '.stray-data', 'uploads');

function placeholder(label: string, hex: string): string {
  const name = `seed-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.svg`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
  <rect width="400" height="300" fill="${hex}"/>
  <rect x="20" y="20" width="360" height="260" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>
  <text x="200" y="155" font-family="system-ui,sans-serif" font-size="22" fill="#fff"
        text-anchor="middle">${label}</text>
</svg>`;
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, name), svg);
  return `/api/photo/${name}`;
}

const BUILDINGS = [
  {
    name: 'Baker Library', aliases: ['Baker', 'the library', 'BKR'],
    lat: 43.7053, lng: -72.2887, room: 'Room 104', floor: '1',
    directions: 'first floor, past the elevators, on the left', hours: 'Mon-Fri 9-5',
  },
  {
    name: 'Collis Student Center', aliases: ['Collis', 'student center'],
    lat: 43.7028, lng: -72.2896, room: 'Front desk', floor: '1',
    directions: 'straight ahead as you come in the main doors', hours: 'Daily 8-8',
  },
  {
    name: 'Alumni Gym', aliases: ['the gym', 'Alumni'],
    lat: 43.7040, lng: -72.2870, room: 'Equipment window', floor: '1',
    directions: 'past the turnstiles, on your right', hours: 'Mon-Sun 6-10',
  },
  {
    name: 'Wilder Hall', aliases: ['Wilder', 'physics'],
    lat: 43.7060, lng: -72.2880, room: 'Room 12', floor: 'basement',
    directions: 'down the stairs by the lecture hall', hours: 'Mon-Fri 10-4',
  },
  {
    name: 'Thayer Dining', aliases: ['Thayer', 'FoCo', 'dining hall'],
    lat: 43.7024, lng: -72.2885, room: 'Cashier desk', floor: '1',
    directions: 'ask at the register on the way in', hours: 'Daily 7-9',
  },
  {
    name: 'Rockefeller Center', aliases: ['Rocky', 'Rockefeller'],
    lat: 43.7047, lng: -72.2905, room: 'Room 3', floor: '1',
    directions: 'the office immediately left of the entrance', hours: 'Mon-Fri 9-5',
  },
];

const SIGHTINGS = [
  { cat: 'water bottle', color: 'navy', desc: 'navy insulated water bottle, dented near the base', hex: '#28405e', b: 0, disp: 'handed_in', hoursAgo: 30, strong: true },
  { cat: 'water bottle', color: 'black', desc: 'black water bottle covered in stickers', hex: '#1c1c1e', b: 0, disp: 'handed_in', hoursAgo: 52, strong: true },
  { cat: 'jacket', color: 'green', desc: 'olive green rain jacket, size M', hex: '#3f5138', b: 1, disp: 'handed_in', hoursAgo: 20, strong: true },
  { cat: 'headphones', color: 'white', desc: 'white over-ear headphones in a soft case', hex: '#8a8a8f', b: 0, disp: 'handed_in', hoursAgo: 8, strong: true },
  { cat: 'notebook', color: 'red', desc: 'red spiral notebook, chemistry notes inside', hex: '#7d2b2b', b: 3, disp: 'handed_in', hoursAgo: 70, strong: false },
  { cat: 'umbrella', color: 'black', desc: 'compact black umbrella, broken rib', hex: '#2a2a2d', b: 1, disp: 'handed_in', hoursAgo: 96, strong: false },
  { cat: 'backpack', color: 'grey', desc: 'grey backpack with a climbing carabiner on the strap', hex: '#4a4a52', b: 2, disp: 'handed_in', hoursAgo: 14, strong: true },
  { cat: 'hat', color: 'blue', desc: 'blue knit beanie', hex: '#2f4f7a', b: 4, disp: 'handed_in', hoursAgo: 44, strong: false },
  { cat: 'sunglasses', color: 'black', desc: 'black sunglasses, one arm slightly bent', hex: '#232326', b: 1, disp: 'handed_in', hoursAgo: 61, strong: false },
  { cat: 'charger', color: 'white', desc: 'white laptop charger, frayed near the brick', hex: '#9b9b9f', b: 0, disp: 'handed_in', hoursAgo: 27, strong: true },
  { cat: 'scarf', color: 'red', desc: 'red wool scarf', hex: '#8c3030', b: 5, disp: 'handed_in', hoursAgo: 88, strong: false },
  { cat: 'lunch box', color: 'pink', desc: 'pink lunch box with a name written on the lid', hex: '#a8557a', b: 4, disp: 'handed_in', hoursAgo: 36, strong: true },

  // Left in place. These decay, and the drain fallback carries them.
  { cat: 'water bottle', color: 'green', desc: 'green metal water bottle on a study table', hex: '#35604a', b: 0, disp: 'in_place', hoursAgo: 1, strong: false },
  { cat: 'notebook', color: 'black', desc: 'black notebook left on a bench', hex: '#242427', b: 5, disp: 'in_place', hoursAgo: 2, strong: false },
  { cat: 'gloves', color: 'grey', desc: 'pair of grey gloves on a radiator', hex: '#55555c', b: 3, disp: 'in_place', hoursAgo: 6, strong: false },
  { cat: 'jacket', color: 'navy', desc: 'navy fleece over the back of a chair', hex: '#26364d', b: 4, disp: 'in_place', hoursAgo: 11, strong: false },

  // High risk: these bypass the challenge entirely and route to Campus Safety.
  { cat: 'wallet', color: 'brown', desc: 'brown leather wallet', hex: '#5c4433', b: 1, disp: 'to_security', hoursAgo: 5, strong: false },
  { cat: 'keys', color: 'silver', desc: 'set of keys on a lanyard', hex: '#6f7278', b: 2, disp: 'to_security', hoursAgo: 18, strong: false },
];

async function main() {
  await assertServerNotRunning();
  await migrate();

  const existing = await query<{ n: number }>(`SELECT count(*)::int AS n FROM buildings`);
  if ((existing[0]?.n ?? 0) > 0) {
    console.log('already seeded — nothing to do');
    return;
  }

  const buildingIds: string[] = [];
  for (const b of BUILDINGS) {
    const bid = id('bld');
    buildingIds.push(bid);
    await query(
      `INSERT INTO buildings
         (id, name, aliases, lat, lng, has_lost_and_found, drain_room, drain_floor,
          directions_text, hours, source, confidence, last_verified_at)
       VALUES ($1,$2,$3,$4,$5,TRUE,$6,$7,$8,$9,'scraped',0.8,now())`,
      [bid, b.name, b.aliases, b.lat, b.lng, b.room, b.floor, b.directions, b.hours],
    );
  }

  for (const s of SIGHTINGS) {
    const photo = placeholder(s.desc.slice(0, 28), s.hex);
    const hidden = s.strong ? placeholder(`${s.cat} reverse`, s.hex) : null;
    const observed = new Date(Date.now() - s.hoursAgo * 36e5).toISOString();
    const risk = riskLevel(s.cat);
    const embedding = await ai.embed(`${s.color} ${s.cat} ${s.desc}`);

    const itemId = id('itm');
    await query(
      `INSERT INTO items (id, category, verification_tier, risk_level, state, embedding)
       VALUES ($1,$2,$3,$4,'open',$5::vector)`,
      [itemId, s.cat, s.strong ? 'strong' : 'weak', risk, vec(embedding)],
    );

    const answerKey = s.strong
      ? [
          { fact: 'the back or underside of it', detail: s.desc.split(', ')[1] ?? 'a scuff' },
          { fact: 'anything written or tucked inside', detail: 'a handwritten name' },
        ]
      : [{ fact: 'a marking on it that a photo of the front would not show', detail: 'a small scratch' }];

    await query(
      `INSERT INTO sightings
         (id, item_id, photo_url, hidden_photo_url, redacted_photo_url, gps_lat, gps_lng,
          observed_at, inferred_building_id, inference_confidence, inference_source,
          category, color, description, marks, redactions, answer_key, risk_level,
          disposition, embedding, enriched, finder_token)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0.9,'vision',$10,$11,$12,$13,$14,$15,$16,$17,$18::vector,TRUE,$19)`,
      [
        id('sgt'), itemId, photo, hidden, s.strong ? null : photo,
        BUILDINGS[s.b]!.lat, BUILDINGS[s.b]!.lng, observed, buildingIds[s.b],
        s.cat, s.color, s.desc,
        JSON.stringify([{ label: 'distinguishing detail', visible: !s.strong }]),
        JSON.stringify(s.strong ? [] : ['a marking on the side']),
        JSON.stringify(answerKey),
        risk, s.disp, vec(embedding), 'seed-operator',
      ],
    );
  }

  console.log(`seeded ${BUILDINGS.length} buildings and ${SIGHTINGS.length} sightings`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
