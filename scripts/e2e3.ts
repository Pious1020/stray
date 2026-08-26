/**
 * Third pass: what happens after a claim passes but the item is not there.
 *
 * This is the common case for anything left in the open, and it is the branch
 * where being wrong is worst — the person has already proved the item is
 * theirs and then walked to an empty bench.
 */
const HOST = process.env.BASE ?? 'http://localhost:3000';
const IMG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function session() {
  let cookie = '';
  return async function call(path: string, init?: RequestInit) {
    const res = await fetch(`${HOST}${path}`, {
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

const QUERY = 'a red spiral notebook with chemistry notes from wilder';

async function claimAndPass(call: ReturnType<typeof session>, email: string) {
  await call('/api/auth', { method: 'POST', body: JSON.stringify({ email }) });
  const search = await call('/api/search', { method: 'POST', body: JSON.stringify({ raw: QUERY }) });
  const first = (search.json?.results ?? [])[0];
  if (!first) return null;
  const itemId = first.itemId ?? first.item_id;
  const claim = await call('/api/claims', { method: 'POST', body: JSON.stringify({ itemId }) });
  const qs = claim.json?.questions ?? [];

  // The weak-tier seeded key is "a marking on it that a photo of the front
  // would not show — a small scratch" (scripts/seed.ts).
  const answers: Record<string, string> = {};
  qs.forEach((q: any, i: number) => {
    answers[q.id] = i === 0 ? 'red notebook' : 'a small scratch marking';
  });
  const attempt = await call(`/api/claims/${claim.json.claimId}/attempt`, {
    method: 'POST', body: JSON.stringify({ answers }),
  });
  return { itemId, passed: attempt.json?.passed === true, attempt };
}

async function main() {
  const owner = session();
  const stamp = Date.now();
  const result = await claimAndPass(owner, `owner-${stamp}@example.com`);
  check('an item is available to claim', Boolean(result?.itemId));
  check('the owner passes the check', result?.passed === true, JSON.stringify(result?.attempt.json).slice(0, 90));
  if (!result?.passed) { console.log(`\n${bad} failing`); process.exit(1); }

  const notThere = await owner(`/api/resolve/${result.itemId}`, {
    method: 'POST', body: JSON.stringify({ outcome: 'not_there' }),
  });
  check('reporting the item missing is accepted', notThere.status < 400, String(notThere.status));

  // Reopened, but reserved. They already proved ownership; nobody else should
  // be racing them for it while they look again (DESIGN 16.5).
  const stranger = session();
  await stranger('/api/auth', { method: 'POST', body: JSON.stringify({ email: `stranger-${stamp}@example.com` }) });
  const strangerSearch = await stranger('/api/search', { method: 'POST', body: JSON.stringify({ raw: QUERY }) });
  const strangerSees = (strangerSearch.json?.results ?? []).some(
    (r: any) => (r.itemId ?? r.item_id) === result.itemId,
  );
  check('a reserved item is not offered to anyone else', !strangerSees);

  const strangerClaim = await stranger('/api/claims', {
    method: 'POST', body: JSON.stringify({ itemId: result.itemId }),
  });
  check('and cannot be claimed by them either', strangerClaim.status >= 400, String(strangerClaim.status));

  // The original claimant keeps access without re-proving anything.
  const ownerAgain = await owner(`/item/${result.itemId}`);
  check('the original claimant still reaches the item', ownerAgain.status === 200, String(ownerAgain.status));

  console.log(`\n${bad === 0 ? 'all passed' : `${bad} failing`}`);
  process.exitCode = bad ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exit(1); });

export {};
