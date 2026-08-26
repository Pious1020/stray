/**
 * Second pass: the paths the happy-path test never touches.
 *
 * Everything here is a branch that only runs under a condition the main flow
 * avoids — a late hidden-side photo, a re-sighting of an already-verified
 * item, a claim that fails all the way through, an item that turned out not to
 * be there. These are exactly the branches that rot silently.
 */
const BASE = process.env.BASE ?? 'http://localhost:3000';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function jar() {
  let cookie = '';
  return {
    get: () => cookie,
    async call(path: string, init?: RequestInit) {
      const res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', cookie, ...(init?.headers ?? {}) },
        redirect: 'manual',
      });
      const sc = res.headers.get('set-cookie');
      if (sc) {
        const pair = sc.split(';')[0]!;
        cookie = cookie ? `${cookie}; ${pair}` : pair;
      }
      const text = await res.text();
      let json: any = null;
      try { json = JSON.parse(text); } catch { /* html */ }
      return { status: res.status, json, text };
    },
  };
}

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

async function main() {
  // ---------------------------------------------------------------------
  // 1. A sighting submitted with no hidden-side photo starts weak, and the
  //    late second photo must both promote the tier AND regenerate the answer
  //    key from that photo. Promoting alone would advertise a strong check
  //    while still holding the weak-tier key (DESIGN 11.1, 11.3).
  // ---------------------------------------------------------------------
  const finder = jar();
  const s1 = await finder.call('/api/sightings', {
    method: 'POST',
    body: JSON.stringify({ photo: PNG, lat: 43.7028, lng: -72.2896, accuracy: 10 }),
  });
  const sid = s1.json?.sightingId;
  await finder.call(`/api/sightings/${sid}/enrich`, { method: 'POST' });

  const beforeHidden = await finder.call(`/api/sightings/${sid}`);
  check('a sighting without the second photo starts weak', beforeHidden.json?.hasHiddenPhoto === false);

  const patched = await finder.call(`/api/sightings/${sid}`, {
    method: 'PATCH',
    body: JSON.stringify({ hiddenPhoto: PNG }),
  });
  check('the hidden-side photo is accepted', patched.status < 400, String(patched.status));

  const afterHidden = await finder.call(`/api/sightings/${sid}`);
  check('the item now holds an answer-key photo', afterHidden.json?.hasHiddenPhoto === true);
  check('the answer-key photo URL is never returned', !JSON.stringify(afterHidden.json).includes('hidden_photo_url'));

  // ---------------------------------------------------------------------
  // 2. Disposition, including the default. An unknown disposition must land on
  //    in_place, because that decays and carries the drain fallback — the
  //    failure mode is mild. Asserting handed_in would claim an item is in a
  //    bin that may be empty (DESIGN 9.3).
  // ---------------------------------------------------------------------
  check('unknown disposition defaults to in_place', beforeHidden.json?.disposition === 'in_place', beforeHidden.json?.disposition);

  const disp = await finder.call(`/api/sightings/${sid}`, {
    method: 'PATCH',
    body: JSON.stringify({ disposition: 'handed_in' }),
  });
  check('the finder can record a handoff after the fact', disp.status < 400);

  // ---------------------------------------------------------------------
  // 3. Claim exhaustion. Three wrong attempts must end in the appeal route,
  //    never a wall, and never with an explanation of what was wrong.
  // ---------------------------------------------------------------------
  const loser = jar();
  await loser.call('/api/auth', { method: 'POST', body: JSON.stringify({ email: `x-${Date.now()}@example.com` }) });
  const search = await loser.call('/api/search', {
    method: 'POST',
    body: JSON.stringify({ raw: 'an olive green rain jacket from the student center' }),
  });
  const target = (search.json?.results ?? [])[0];
  const itemId = target?.itemId ?? target?.item_id;
  check('search found a jacket to claim', Boolean(itemId), `${target?.color} ${target?.category}`);

  const claim = await loser.call('/api/claims', { method: 'POST', body: JSON.stringify({ itemId }) });
  const qs = claim.json?.questions ?? [];
  const junk: Record<string, string> = {};
  qs.forEach((q: any) => { junk[q.id] = 'no idea'; });

  let last: any = null;
  for (let i = 0; i < 3; i++) {
    last = await loser.call(`/api/claims/${claim.json.claimId}/attempt`, {
      method: 'POST',
      body: JSON.stringify({ answers: junk }),
    });
    if (last.json?.cooldownSeconds) {
      await new Promise((r) => setTimeout(r, (last.json.cooldownSeconds + 1) * 1000));
    }
  }
  check('three wrong attempts exhaust the claim', last?.json?.exhausted === true, JSON.stringify(last?.json).slice(0, 90));
  check('exhaustion still explains nothing about the answers',
    !/matched|correct answer|score|confidence|grader/i.test(JSON.stringify(last?.json)));

  const fourth = await loser.call(`/api/claims/${claim.json.claimId}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ answers: junk }),
  });
  check('a fourth attempt is refused outright', fourth.status >= 400 || fourth.json?.exhausted === true);

  const appeal = await loser.call(`/api/claims/${claim.json.claimId}/appeal`, {
    method: 'POST',
    body: JSON.stringify({ text: 'I have a photo of me wearing it from last week.' }),
  });
  check('the appeal route accepts a human review request', appeal.status < 400, String(appeal.status));

  // ---------------------------------------------------------------------
  // 4. High-risk items. A wallet must never produce a claimable candidate and
  //    must never yield a location (DESIGN 12.5).
  // ---------------------------------------------------------------------
  const wallet = await loser.call('/api/search', {
    method: 'POST',
    body: JSON.stringify({ raw: 'my brown leather wallet, lost near the student center' }),
  });
  const walletHits = (wallet.json?.results ?? []).filter((r: any) => r.category === 'wallet');
  check('a wallet never appears as a claimable candidate', walletHits.length === 0, `${walletHits.length} hits`);

  console.log(`\n${failures === 0 ? 'all passed' : `${failures} failing`}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exit(1); });

export {};
