/**
 * Fifth pass: the movement chain.
 *
 * Two people photographing the same object must produce one item with two
 * sightings, not two items (DESIGN 4). And once someone has proved that item
 * is theirs, a later sighting of it must reach them directly, with no second
 * challenge — which is the whole reason verification is permanent
 * (DESIGN 16.2).
 */
const ORIGIN = process.env.BASE ?? 'http://localhost:3000';

// The same bytes twice. Identical photos must describe identically, or
// clustering has nothing to work with.
const SAME_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mNk+M9QzzCKRsEoGgWjAAAoTQMBqHqtxAAAAABJRU5ErkJggg==';

function session() {
  let cookie = '';
  return async function call(path: string, init?: RequestInit) {
    const res = await fetch(`${ORIGIN}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', cookie, ...(init?.headers ?? {}) },
      redirect: 'manual',
    });
    const sc = res.headers.get('set-cookie');
    if (sc) { const p = sc.split(';')[0]!; cookie = cookie ? `${cookie}; ${p}` : p; }
    const text = await res.text();
    let json: any = null; try { json = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, json, text };
  };
}

let bad = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) bad++;
}

async function submit(call: ReturnType<typeof session>, disposition: string) {
  const r = await call('/api/sightings', {
    method: 'POST',
    body: JSON.stringify({ photo: SAME_PHOTO, lat: 43.7053, lng: -72.2887, accuracy: 9 }),
  });
  const sid = r.json.sightingId;
  await call(`/api/sightings/${sid}/enrich`, { method: 'POST' });
  await call(`/api/sightings/${sid}`, { method: 'PATCH', body: JSON.stringify({ disposition }) });
  return sid;
}

async function main() {
  const finderA = session();
  const finderB = session();

  const first = await submit(finderA, 'in_place');
  const a = await finderA(`/api/sightings/${first}`);
  check('first sighting is enriched and described', a.json?.enriched === true, a.json?.description ?? '');

  // Same object, seen later, by someone else, now in a bin.
  const second = await submit(finderB, 'handed_in');
  const b = await finderB(`/api/sightings/${second}`);
  check('second sighting is enriched', b.json?.enriched === true);

  const itemA = a.json?.itemId ?? a.json?.item_id;
  const itemB = b.json?.itemId ?? b.json?.item_id;
  check(
    'two photos of the same object become one item, not two',
    Boolean(itemA) && itemA === itemB,
    `${itemA} vs ${itemB}`,
  );

  const page = await finderA(`/item/${itemA}`);
  check('the item page shows the movement chain', page.status === 200);
  const seenTwice = (page.text.match(/\/api\/photo\//g) ?? []).length >= 2;
  check('both sightings appear on it', seenTwice);

  // ---------------------------------------------------------------------
  // Verification is permanent. Someone who has passed the check on this item
  // owns its record from then on, so a later sighting reaches them directly —
  // no second challenge (DESIGN 16.2). Without this, an owner whose bottle is
  // moved to a bin after they claimed it would have to prove it is theirs a
  // second time.
  // ---------------------------------------------------------------------
  const owner = session();
  await owner('/api/auth', { method: 'POST', body: JSON.stringify({ email: `chain-${Date.now()}@example.com` }) });

  const claim = await owner('/api/claims', { method: 'POST', body: JSON.stringify({ itemId: itemA }) });
  const qs = claim.json?.questions ?? [];
  const answers: Record<string, string> = {};
  qs.forEach((q: any, i: number) => {
    // The mock's answer key for a front-only sighting is a marking on the
    // side; for one with a hidden photo it is a scuff near the base.
    answers[q.id] = i === 0 ? `${a.json?.description ?? 'item'}` : 'a scuff near the base sticker marking';
  });
  const attempt = await owner(`/api/claims/${claim.json.claimId}/attempt`, {
    method: 'POST', body: JSON.stringify({ answers }),
  });
  check('the owner passes on the clustered item', attempt.json?.passed === true,
    JSON.stringify(attempt.json).slice(0, 80));

  if (attempt.json?.passed) {
    const before = await owner('/api/notifications');
    const beforeCount = JSON.stringify(before.json ?? {}).split('strong_match').length;

    // The same object, seen a third time by yet another passer-by.
    const finderC = session();
    await submit(finderC, 'handed_in');

    const after = await owner('/api/notifications');
    const afterCount = JSON.stringify(after.json ?? {}).split('strong_match').length;
    check('a later sighting reaches the person who already verified it',
      afterCount > beforeCount, `${beforeCount} -> ${afterCount}`);
    check('and does so without asking them to prove ownership again',
      /seen again/i.test(JSON.stringify(after.json ?? {})));
  }

  console.log(`\n${bad === 0 ? 'all passed' : `${bad} failing`}`);
  process.exitCode = bad ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exit(1); });

export {};
