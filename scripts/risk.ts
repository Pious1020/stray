/**
 * Risk classification, checked directly.
 *
 * This runs without a server or a database because it is pure, and because the
 * failure it guards against is silent: a category wrongly marked high-risk
 * disappears from search and routes to Campus Safety, and nobody files a bug
 * about an item they never saw.
 */
import { riskLevel } from '../lib/policy';

const HIGH = [
  'wallet', 'purse', 'phone', 'iPhone', 'smartphone', 'laptop', 'MacBook Pro',
  'tablet', 'iPad', 'keys', 'key', 'keychain', 'keyring', 'car key fob',
  'passport', 'student ID', 'ID card', 'driver licence', 'credit card',
  'medication', 'prescription bottle', 'inhaler', 'EpiPen', 'chequebook', 'cash',
];

// Ordinary property. Each of these was, or would be, a false positive under a
// naive substring test.
const NORMAL = [
  'headphones', 'earphones', 'water bottle', 'jacket', 'backpack', 'notebook',
  'idea book', 'umbrella', 'scarf', 'gloves', 'hat', 'sunglasses', 'charger',
  'lunch box', 'keyboard', 'cardigan', 'phonebook stand', 'monkey plush',
];

let bad = 0;
for (const c of HIGH) {
  const got = riskLevel(c);
  if (got !== 'high') { console.log(`FAIL  "${c}" should be high, got ${got}`); bad++; }
}
for (const c of NORMAL) {
  const got = riskLevel(c);
  if (got !== 'normal') { console.log(`FAIL  "${c}" should be normal, got ${got}`); bad++; }
}
for (const c of [null, undefined, '', '   ', '???']) {
  if (riskLevel(c as any) !== 'normal') { console.log(`FAIL  ${JSON.stringify(c)} should be normal`); bad++; }
}

console.log(
  bad === 0
    ? `PASS  risk classification: ${HIGH.length} high, ${NORMAL.length} normal, 5 empty cases`
    : `${bad} failing`,
);
process.exit(bad ? 1 : 0);
