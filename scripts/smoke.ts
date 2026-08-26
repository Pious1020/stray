/** End-to-end check of the retrieval pipeline against seeded data. */
import { ai } from '../lib/ai';
import { query } from '../lib/db';
import { describeReport, rankCandidates, retrieveCandidates } from '../lib/matching';
import { assertServerNotRunning } from '../lib/db/guard';

async function main() {
  await assertServerNotRunning();
  const buildings = await query<{ id: string; name: string; aliases: string[] }>(
    `SELECT id, name, aliases FROM buildings ORDER BY name`,
  );

  const raw = 'a navy water bottle with a dent, left in the library';
  const parsed = await ai.parseLostReport({ raw, buildings });
  const embedding = await ai.embed(describeReport(parsed));
  const candidates = await retrieveCandidates({
    embedding,
    buildingIds: parsed.buildingIds,
    since: new Date(Date.now() - 14 * 864e5),
  });
  const ranked = await rankCandidates(parsed, candidates);

  console.log(`parsed: category=${parsed.category} color=${parsed.color} buildings=${parsed.buildingIds.length}`);
  console.log(`candidates=${candidates.length} ranked=${ranked.length}`);
  for (const r of ranked.slice(0, 4)) {
    console.log(`  ${r.score.toFixed(3)}  ${r.color} ${r.category} [${r.disposition}] @ ${r.building_name}`);
  }

  const high = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM sightings WHERE risk_level = 'high'`,
  );
  const leaked = ranked.filter((r) => r.category === 'wallet' || r.category === 'keys');
  console.log(`high-risk rows in db: ${high[0]!.n}; high-risk rows leaked into results: ${leaked.length}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
