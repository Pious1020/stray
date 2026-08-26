/**
 * End-to-end pass over the whole product against a running server.
 *
 * Exercises the two sides in the order they happen in life: a finder submits,
 * enrichment lands, a loser searches, claims, answers, and confirms. Each step
 * asserts the thing that would actually be wrong if it broke — not that a
 * request returned 200.
 */
const BASE = process.env.BASE ?? 'http://localhost:3000';

// A 1x1 PNG. The mock model layer cannot see images anyway; what matters here
// is that the upload path, the storage round-trip and the enrich pass all run.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let cookie = '';

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...(init?.headers ?? {}) },
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const pair = setCookie.split(';')[0]!;
    cookie = cookie ? `${cookie}; ${pair}` : pair;
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* html page */
  }
  return { status: res.status, json, text };
}

function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

async function main() {
  // ---------------------------------------------------------------- finder
  const submit = await call('/api/sightings', {
    method: 'POST',
    body: JSON.stringify({ photo: PNG, lat: 43.7053, lng: -72.2887, accuracy: 12 }),
  });
  const sightingId = submit.json?.sightingId;
  check('finder submit returns a saved sighting immediately', Boolean(sightingId), sightingId);

  await call(`/api/sightings/${sightingId}/enrich`, { method: 'POST' });
  const enriched = await call(`/api/sightings/${sightingId}`);
  check('enrichment lands out of band', enriched.json?.enriched === true);
  check(
    'location inferred without the finder typing anything',
    Boolean(enriched.json?.buildingName || enriched.json?.landmark),
    enriched.json?.buildingName ?? enriched.json?.landmark,
  );

  // ----------------------------------------------------------------- loser
  const search = await call('/api/search', {
    method: 'POST',
    body: JSON.stringify({ raw: 'a navy water bottle with a dent, left in the library' }),
  });
  const results = search.json?.results ?? [];
  check('search returns ranked candidates', results.length > 0, `${results.length} results`);
  check(
    'best match is the navy bottle',
    results[0]?.color === 'navy' && results[0]?.category === 'water bottle',
    `${results[0]?.color} ${results[0]?.category}`,
  );
  check(
    'no high-risk item is offered as a claimable candidate',
    !results.some((r: any) => ['wallet', 'keys'].includes(r.category)),
  );

  // ----------------------------------------------------------------- claim
  // A fresh account per run. Claims are unique per (item, user), so reusing
  // one would inherit the previous run's attempt count and cooldown.
  const email = `e2e-${Date.now()}@example.com`;
  await call('/api/auth', { method: 'POST', body: JSON.stringify({ email }) });
  const itemId = results[0]?.itemId ?? results[0]?.item_id;
  const claim = await call('/api/claims', { method: 'POST', body: JSON.stringify({ itemId }) });
  const questions = claim.json?.questions ?? [];
  check('claim opens with a question set', questions.length > 0, `${questions.length} questions`);
  check('first question is a screener', questions[0]?.screener === true);
  check(
    'no question presupposes its own answer',
    !questions.some((q: any) => /what is written|which sticker/i.test(q.prompt)),
  );

  // A guesser who knows only what the listing shows must not get through.
  const guess: Record<string, string> = {};
  questions.forEach((q: any, i: number) => {
    guess[q.id] = i === 0 ? 'navy water bottle' : 'not sure, maybe a logo';
  });
  const wrong = await call(`/api/claims/${claim.json.claimId}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ answers: guess }),
  });
  check('a plausible guesser is refused', wrong.json?.passed === false);
  check(
    'refusal reveals nothing about which answers matched',
    !JSON.stringify(wrong.json).match(/matched|correct|score|confidence|grader/i),
    JSON.stringify(wrong.json).slice(0, 120),
  );
  check('refusal states attempts remaining', wrong.json?.attemptsRemaining === 2, String(wrong.json?.attemptsRemaining));
  check('a cooldown is imposed between attempts', wrong.json?.cooldownSeconds > 0, `${wrong.json?.cooldownSeconds}s`);

  // The true owner, answering from the hidden side. The seeded answer key for
  // this item is known to the fixture in scripts/seed.ts, so the test can
  // answer truthfully without reaching into the database — which matters
  // because the running server holds the only writable handle to it.
  const truthful: Record<string, string> = {};
  questions.forEach((q: any, i: number) => {
    truthful[q.id] =
      i === 0 ? 'navy water bottle' : i === 1 ? 'dented near the base' : 'a handwritten name';
  });

  // Wait out the cooldown the previous attempt imposed. It is deliberately
  // short on the second attempt precisely so an honest owner is not punished.
  await new Promise((r) => setTimeout(r, (wrong.json.cooldownSeconds + 1) * 1000));

  const right = await call(`/api/claims/${claim.json.claimId}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ answers: truthful }),
  });
  check('the true owner passes', right.json?.passed === true, right.json?.error ?? '');

  const reveal = JSON.stringify(right.json?.reveal ?? right.json ?? {});
  check(
    'passing reveals the location and the desk details',
    /Baker|Room|floor|elevators/i.test(reveal),
    reveal.slice(0, 140),
  );

  // A passed claim is not a recovery. Only the claimant's own confirmation
  // makes it one (DESIGN 16.4).
  const midSearch = await call('/api/search', {
    method: 'POST',
    body: JSON.stringify({ raw: 'a navy water bottle with a dent, left in the library' }),
  });
  check(
    'a claimed item stops being offered to other searchers',
    !(midSearch.json?.results ?? []).some((r: any) => (r.itemId ?? r.item_id) === itemId),
  );

  const resolved = await call(`/api/resolve/${itemId}`, {
    method: 'POST',
    body: JSON.stringify({ outcome: 'found' }),
  });
  check('the claimant can confirm recovery', resolved.status < 400, String(resolved.status));

  console.log('\ndone');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
