/**
 * Policy constants and the small decisions that depend on them.
 * Everything here traces to a numbered decision in DESIGN.md.
 */

export const POLICY = {
  // Claim attempts (DESIGN 12.3). Three per item is enough for an honest owner
  // who fumbles a phrasing and not enough to enumerate a free-response answer
  // space. The weekly account cap catches fishing across many items.
  attemptsPerItem: 3,
  attemptsPerAccountPerWeek: 10,
  // Invisible to a person, fatal to a script.
  cooldownSecondsByAttempt: [0, 60, 300],

  // Resolution (DESIGN 16.4, 16.5).
  claimedPendingTimeoutDays: 7,
  resolutionCheckAfterHours: 2,
  reopenReservationDays: 3,

  // An in-place sighting decays in ranking and gains a stale badge. It is
  // never deleted: items resurface weeks later and the movement chain needs
  // the history (DESIGN 4.1, 13.8).
  inPlaceStaleAfterHours: 3,

  // Matching (DESIGN 15.2). Strong matches email immediately; weak ones batch
  // into a digest. Three false alarms and the channel is dead forever.
  strongMatchThreshold: 0.82,
  weakMatchThreshold: 0.62,
  candidateLimit: 50,
  rerankLimit: 12,

  // Only shown when the desk is genuinely close (DESIGN 19.8).
  deskUpgradeMaxMinutes: 3,

  searchDefaultDays: 7,
} as const;

/**
 * Categories that bypass the AI challenge entirely and route to Campus Safety
 * (DESIGN 12.5). These do not get a location reveal, because the destination
 * is a staffed desk that runs its own ID check — which removes the risk rather
 * than managing it. Getting a water bottle wrong costs someone $30. Getting a
 * wallet with a driver's license in it wrong is identity theft the platform
 * facilitated.
 */
/**
 * Categories that bypass the AI challenge entirely and route to Campus Safety
 * (DESIGN 12.5). These do not get a location reveal, because the destination
 * is a staffed desk that runs its own ID check — which removes the risk rather
 * than managing it. Getting a water bottle wrong costs someone $30. Getting a
 * wallet with a driver's license in it wrong is identity theft the platform
 * facilitated.
 */
export const HIGH_RISK_TERMS = [
  'wallet', 'purse', 'billfold',
  'id', 'ids', 'licence', 'license', 'passport', 'visa',
  'key', 'keys', 'keychain', 'keyring', 'keyfob', 'fob',
  'phone', 'iphone', 'smartphone', 'laptop', 'macbook', 'tablet', 'ipad',
  'medication', 'medicine', 'prescription', 'inhaler', 'epipen', 'insulin',
  'card', 'cards', 'chequebook', 'checkbook', 'cash',
] as const;

/** Multi-word forms that only mean anything together. */
export const HIGH_RISK_PHRASES = [
  'id card', 'credit card', 'debit card', 'bank card', 'student id', 'key card',
] as const;

/**
 * Whole-word matching, deliberately.
 *
 * A substring test looks equivalent and is not: "headphones" contains "phone"
 * and "idea book" contains "id", so a naive check quietly routes ordinary
 * property to Campus Safety and removes it from search entirely. The failure
 * is invisible — those items simply never appear, and nobody reports a bug for
 * a thing they never saw.
 *
 * Erring the other way is worse, so the term list is generous. But it has to
 * be generous about words, not about letters.
 */
export function riskLevel(category: string | null | undefined): 'normal' | 'high' {
  if (!category) return 'normal';
  const normalized = category.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!normalized) return 'normal';

  if (HIGH_RISK_PHRASES.some((phrase) => normalized.includes(phrase))) return 'high';

  const words = new Set(normalized.split(' '));
  return HIGH_RISK_TERMS.some((term) => words.has(term)) ? 'high' : 'normal';
}

export function cooldownFor(attemptsUsed: number): number {
  const table = POLICY.cooldownSecondsByAttempt;
  return table[Math.min(attemptsUsed, table.length - 1)] ?? 300;
}

/** In-place sightings decay in ranking. Handed-in ones do not (DESIGN 13.7). */
export function isStale(disposition: string, observedAt: Date | string): boolean {
  if (disposition !== 'in_place') return false;
  const t = typeof observedAt === 'string' ? new Date(observedAt) : observedAt;
  const hours = (Date.now() - t.getTime()) / 36e5;
  return hours > POLICY.inPlaceStaleAfterHours;
}

export function ageLabel(observedAt: Date | string): string {
  const t = typeof observedAt === 'string' ? new Date(observedAt) : observedAt;
  const mins = Math.max(1, Math.round((Date.now() - t.getTime()) / 6e4));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Rough campus-scale distance. Good enough to rank buildings by proximity. */
export function metersBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / 80));
}
