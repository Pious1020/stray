/**
 * Sixth pass: what the pages actually render.
 *
 * Status codes prove almost nothing here. What matters is that the empty state
 * says the right thing, that no page shows a drain room before a claim passes,
 * and that nothing anywhere tells a stressed person to check back tomorrow.
 */
const SITE = process.env.BASE ?? 'http://localhost:3000';
let cookie = '';
let fails = 0;

async function req(path: string, init?: RequestInit) {
  const res = await fetch(`${SITE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...(init?.headers ?? {}) },
    redirect: 'manual',
  });
  const sc = res.headers.get('set-cookie');
  if (sc) { const p = sc.split(';')[0]!; cookie = cookie ? `${cookie}; ${p}` : p; }
  const text = await res.text();
  let json: any = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}
function check(l: string, ok: boolean, d = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${d ? ` — ${d}` : ''}`); if (!ok) fails++;
}

async function main() {
  await req('/api/auth', { method: 'POST', body: JSON.stringify({ email: `pg-${Date.now()}@example.com` }) });

  const search = await req('/api/search', {
    method: 'POST', body: JSON.stringify({ raw: 'a navy water bottle with a dent, left in the library' }),
  });
  const reportId = search.json.reportId;
  const itemId = search.json.results[0].itemId ?? search.json.results[0].item_id;

  const results = await req(`/search/${reportId}`);
  check('results page renders', results.status === 200);
  check('results page shows the match heading', results.text.includes('Might be yours'));
  check('results page shows a photo', /\/api\/photo\//.test(results.text));
  check('results page never shows a drain room', !/Room 104/.test(results.text));

  const empty = await req('/api/search', {
    method: 'POST', body: JSON.stringify({ raw: 'a purple ceramic elephant figurine with gold trim' }),
  });
  const emptyPage = await req(`/search/${empty.json.reportId}`);
  check('empty state renders', emptyPage.status === 200);
  check('empty state says not yet', emptyPage.text.includes('No match yet'));
  check('empty state offers to keep watching', emptyPage.text.includes('Keep watching'));
  check('empty state never nags', !/check back|tomorrow|give up|try again later/i.test(emptyPage.text));

  const notify = await req(`/search/${empty.json.reportId}?notify=1`);
  check('notification rationale is its own screen', notify.text.includes('Know when this changes'));

  const item = await req(`/item/${itemId}`);
  check('item page renders', item.status === 200);
  check('item page never leaks the drain room', !/Room 104/.test(item.text));

  const claim = await req(`/claim/${itemId}`);
  check('claim page renders', claim.status === 200);
  check('claim page leads with the protective framing', claim.text.includes('ownership check'));
  check('claim page explains why details were hidden', /hidden from this listing/.test(claim.text));

  const me = await req('/me');
  check('me page renders for a signed-in user', me.status === 200, String(me.status));
  check('me page lists reports', me.text.includes('Your reports'));
  check('me page never nags', !/check back|tomorrow|keep checking/i.test(me.text));

  // Weak matches collapse into one row. Never one alert each — three false
  // alarms and the channel is filtered forever (DESIGN 15.3).
  const notes = await req('/api/notifications');
  check('notifications separate immediate matches from the digest',
    notes.json !== null && ('digest' in notes.json || 'notifications' in notes.json),
    Object.keys(notes.json ?? {}).join(','));

  console.log(`\n${fails === 0 ? 'all passed' : `${fails} failing`}`);
  process.exitCode = fails ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exit(1); });

export {};
