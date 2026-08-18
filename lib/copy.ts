/**
 * Every user-facing string lives here.
 *
 * This is not a i18n scaffold. It exists because the wording is the research
 * output (DESIGN.md section 19.6), and scattering it through components makes
 * it impossible to see what the product actually says, or to change a framing
 * decision without hunting. Read section 19.7 before editing anything here —
 * several obvious-sounding alternatives are actively harmful.
 */

export const COPY = {
  brand: 'Stray',

  home: {
    lostCta: 'I lost something',
    foundCta: 'I found something',
    tagline: 'Campus lost & found.',
  },

  // ---------------------------------------------------------------- finder
  // Bounded responsibility, not relief and not reward (DESIGN 19.1).
  // "left behind" beats "lost": it does not ask the finder to resolve the
  // ambiguity before acting.
  finder: {
    prompt: 'See something left behind?',
    action: 'Snap it — no need to move it.',
    efficacy: 'One photo can help its owner find it.',
    meta: 'Anonymous · no account',
    shoot: 'Take photo',

    // The sighting is already saved by the time this renders (DESIGN 9.2).
    done: 'Done. You can keep going.',
    doneSub: 'Nothing else is needed.',

    dispositionPrompt: 'Optional: what happened to it?',
    leftIt: 'Left it here',
    handedIn: 'Took it to lost & found',

    // Only shown when the desk is genuinely close. A desk eight minutes away
    // reminds people why they did not want responsibility (DESIGN 19.8).
    deskUpgrade: (mins: number) =>
      `Lost & found is about ${mins} minute${mins === 1 ? '' : 's'} away if you're already headed that way.`,

    hiddenPhotoPrompt: 'One more, of the other side?',
    hiddenPhotoWhy:
      "Something the photo doesn't show is what proves the item is really theirs. This one is never shown to anyone.",
    hiddenPhotoSkip: 'Skip',

    locationChip: (place: string) => `${place}`,
    locationWrong: 'wrong?',

    // High-risk items bypass verification entirely (DESIGN 12.5).
    securityHeading: 'Please take this to Campus Safety.',
    securityBody:
      "This looks like it has someone's identity or access in it. Stray won't post a location for items like this — the desk will check ID and hand it back directly.",
    securityLastSeen: 'Where did you see it?',

    // Offered after the sighting is already saved, never before. An anonymous
    // finder has no investment and wants to leave; the most this ask should
    // ever get is an optional email (DESIGN 19.5, 16.8).
    emailOffer: 'Want to know if this helps someone?',
    emailLabel: 'Email (optional)',

    // Later, on success. Teaches efficacy, not status (DESIGN 19.6).
    receipt: 'Your photo helped this get back to its owner.',
  },

  // ----------------------------------------------------------------- loser
  search: {
    prompt: 'What are you looking for?',
    placeholder: 'a black water bottle with stickers, left in the library yesterday',
    addPhoto: 'Add a photo',
    lastSeen: 'Where did you last have it?',
    go: 'Search',

    stages: [
      'Reading your description',
      'Checking sightings',
      'Ranking what fits',
    ],

    resultsHeading: 'Might be yours',
    claimCta: 'This is mine',
  },

  // The empty state is a subscription, not a retention problem (DESIGN 19.3).
  // Never "check back tomorrow" — that hands the monitoring burden back to a
  // stressed person and delivers repeated disappointment with no new
  // information.
  empty: {
    heading: 'No match yet.',
    body:
      "New sightings can appear after you search. Save this report and Stray will keep checking, so you don't have to.",
    cta: 'Keep watching',
    edit: 'Edit search',

    notifyHeading: 'Know when this changes.',
    notifyBody: 'Turn on match alerts and Stray can bring you back when a new candidate appears.',
    notifyCta: 'Turn on match alerts',

    drainFallback: (building: string, room: string, hours: string) =>
      `Custodial takes found items in ${building} to ${room}${hours ? `, open ${hours}` : ''}.`,
  },

  // ----------------------------------------------------------------- claim
  // Framed as protecting their property, not testing their honesty. A
  // rejection under the wrong framing reads as "the machine thinks you are
  // lying about your own possessions" (DESIGN 19.4).
  claim: {
    heading: 'A quick ownership check',
    body:
      "Some identifying details were hidden from this listing so another person can't use them to claim the item.",
    body2:
      "Stray's automated check will ask about two or three of those details before showing pickup information. If it can't confirm your claim, you can ask a person to review it.",
    start: 'Start',
    progress: (n: number, total: number) => `${n} of ${total}`,
    dontRemember: "I don't remember this detail",
    addContext: 'Add context',
    submit: 'Submit answers',

    passHeading: 'Ownership confirmed',
    passSub: "Here's where it was seen.",

    // Reports a system state, not a verdict on the person. No confidence
    // score: it has no user value and invites arguments about thresholds.
    failHeading: 'Not confirmed yet.',
    failBody:
      "The ownership check couldn't confirm this claim from those answers. For security, Stray can't show which details matched.",
    triesLeft: (n: number) => `${n} tr${n === 1 ? 'y' : 'ies'} left`,
    tryAgain: 'Try again',
    cooldown: (secs: number) => `You can try again in ${secs}s.`,

    // The appeal is the primary action here, not a footnote link
    // (DESIGN 12.4, 19.4).
    finalHeading: "The automated check couldn't confirm this claim.",
    finalBody:
      'That does not mean the item isn\'t yours. A person can review your answers and any extra context you add. The hidden details will stay private.',
    appealCta: 'Ask for human review',
    appealPlaceholder:
      'Anything that would help a person confirm this is yours — a photo of you with it, a receipt, a serial number.',
    appealSent: "Sent. A person will look at this and get back to you.",

    // Hit when someone opens more claims than a person losing things plausibly
    // would. Neutral and factual on purpose: this is a rate limit, not an
    // accusation, and DESIGN 19.7 rules out language implying a verdict.
    weeklyLimit:
      "You've opened a lot of claims this week. Stray limits that to keep the check meaningful — try again in a few days, or ask a person to review.",

    next: 'Next',

    // A failed claim degrades to a route, never a wall (DESIGN 12.4).
    routeToDesk: (building: string, room: string) =>
      `In the meantime, ${building}'s lost & found is ${room}. They can help you directly.`,
  },

  // ------------------------------------------------------------ resolution
  resolve: {
    question: 'Did you get it?',
    found: 'Found it',
    notThere: "Wasn't there",
    moved: 'It had moved',

    // Success is the peak; the recruitment ask is a light postscript, never
    // the bill arriving after dinner (DESIGN 19.5).
    foundHeading: 'Found it.',
    foundSub: 'Glad it made it back.',
    benefactor:
      "Someone you'll probably never meet took a few seconds to post it for you.",

    // A cue-response plan, not an identity ask. "Become a finder" is an
    // aspiration nobody follows through on (DESIGN 19.5).
    payForward: 'Next time you spot something left behind, take one Stray photo.',
    payForwardCta: "I'm in",

    intention:
      "If I see something clearly left behind on campus, I'll open Stray and post one photo.",
    addToHomeScreen: 'Add Stray to Home Screen',

    // Offered after their first finder submission, not before (DESIGN 19.5).
    impactOffer: 'If this sighting helps someone get their item back, want to know?',
    impactCta: 'Tell me',

    notThereHeading: "Sorry — it wasn't there.",
    notThereBody:
      "That happens with things left in the open. This item is still yours to claim for the next few days, and we'll tell you if it's seen again.",
  },

  // ------------------------------------------------------------------ item
  item: {
    chainHeading: 'Where it has been seen',
    // Loser-facing counterpart to finder.securityBody. Same policy, told from
    // the other side: the desk runs its own ID check, so there is nothing for
    // Stray to verify and nothing for it to reveal (DESIGN 12.5).
    highRiskHeading: 'This one is at Campus Safety.',
    highRiskBody:
      "Anything with someone's identity or access in it goes straight to the desk. Bring ID and they can hand it back to you directly — there's nothing to answer here.",
    recoveredBadge: 'back with its owner',
    claimedBadge: 'someone is collecting this',
  },

  // -------------------------------------------------------------------- me
  me: {
    heading: 'Your reports',
    // The whole point of a standing report is that nobody has to keep
    // checking, so nothing on this page may nag (DESIGN 19.3).
    activeBadge: 'watching',
    closedRecovered: 'found',
    closedOther: 'closed',
    matchesHeading: 'Matches so far',
    noMatches: 'Nothing yet. Stray is still checking.',
    noReports: "You don't have any reports yet.",
    startReport: 'Search for something',
    digestHeading: 'Weaker matches',
  },

  // ------------------------------------------------------------------ misc
  auth: {
    heading: 'Save this report',
    body: 'So Stray can reach you when something matches.',
    emailLabel: 'Email',
    cta: 'Save',
  },

  disposition: {
    in_place: 'left in place',
    handed_in: 'in a bin',
    to_security: 'at Campus Safety',
  } as Record<string, string>,

  staleBadge: 'may be gone',

  errorGeneric: 'Something went wrong. Try that again.',
} as const;
