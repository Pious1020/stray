# Lost & Found Network — Design Notes

Working name: TLTN (The Lost Things Network). Not final.
Status: design phase. Nothing built.

---

## 1. What it is

A campus lost-and-found network. Two sides:

- **Finder** — sees an unattended item, photographs it, walks away. Anonymous, no account, target under 15 seconds.
- **Loser** — searches for their item by place and time. Has an account. Proves ownership via an AI check before the exact location is revealed.

Free for both sides. Monetization deferred deliberately.

---

## 2. Prior art

Adjacent products exist; the combination does not.

- **Tag-scan returns** (Apple AirTag Lost Mode, PetHub, Dynotag, Okoban, ReturnMe): mature, mostly free. Requires the owner to have pre-tagged the item.
- **Venue lost-and-found SaaS** (Chargerback, NotLost, Crowdfind, RepoApp, iLost): real businesses, hold exclusive contracts with airports, hotels, stadiums. They own intake and monetize return shipping.
- **Peer-to-peer boards** (Nextdoor, Facebook groups, campus subreddits): free, unstructured, low signal.

Not found anywhere: paid or unpaid finder participation combined with AI-gated ownership verification for untagged items.

---

## 3. Decisions made

### 3.1 Free at launch

No fee to claim, no ads, no bounties. Rationale:

- A fee to learn where your own property is reads as ransom, and in many US jurisdictions found property above a value threshold must be turned in to police. Legal exposure with no upside at this volume.
- Ad revenue at campus scale is roughly $2/month. It cannot pay for the damage it does to the reveal moment, which is the only moment the product feels good.
- Paying finders creates a theft incentive: it pays people to remove items from existing lost-and-found bins and re-log them for the payout.

Revisit monetization only after supply density exists. Likely candidates, in order: physical tags sold as merch; claim-side convenience (shipping, delivery); institutional licensing.

### 3.2 Two lanes, no conflict

- **Tagged items** bypass the registry entirely. Scan pushes the owner directly. Tags are also a merch product and a visible advertisement.
- **Untagged items** go through the sighting registry described below. This is the novel part and where the AI earns its place.

### 3.3 QR codes go on places, not items

A sticker in a hallway is a poster with a shortcut, not a location mechanism — items are lost on benches and in classrooms, not next to the bins where stickers can go. Its real value is discovery: nobody knows the product exists. A plain short URL does the same job; pre-filling the building is a minor bonus.

### 3.4 Both in-place and handed-in sightings are accepted

Handed-in records stay true. In-place records decay but cover the common case where the loser realizes quickly and is still nearby. Both are supported, ranked, and labeled honestly.

---

## 4. Core model: sightings, not inventory

**Nobody in the system knows where any item is.** They know where someone *saw* it, and when. Items move — custodial staff, thieves, good samaritans, weather — and none of those actors are on the network. Any design that treats a record as "the item is here" will lie to users constantly.

So the model splits:

- **Sighting** — atomic, immutable observation. Photo, place, time, in-place-or-handed-in. Created by a finder. Never edited, never deleted.
- **Item** — inferred. A cluster of sightings the system believes describe the same physical object. Created by the system, not by users. Linked by image similarity + same building + same category.

One bottle: sighting on a bench at 2pm, sighting in a bin at 5pm. Two sightings, one item, a movement history the loser can read.

### 4.1 Consequences

**Every building has a known drain.** Custodial staff do not need to be on the network — we only need to know where that building's staff take found items. Static data, collected once per building. A cold in-place sighting then carries a deterministic fallback: "seen on this bench 3h ago. Not there? Custodial takes items to Room 104."

**The loser is the only truth sensor.** After they go look, ask one question: found it? / not there? / it had moved. This is free ground truth, it marks stale sightings so the next person doesn't chase them, and it is the highest-value single interaction in the product.

**Sightings decay, they are never deleted.** An in-place sighting at three hours is downgraded and shown with the drain fallback attached. Handed-in sightings do not decay. Confidence, not deletion.

**Re-sighting is a feature.** A second person photographing the same bottle in a bin is the chain updating itself. The network self-corrects as it gets denser.

**Recovered items must be marked recovered**, or several people keep hunting an item that is already home. Falls out of the loser feedback question.

---

## 5. Building and drain data

### 5.1 Schema

```
building
  id, name
  aliases[]              # "Baker", "Baker Hall", "BKR" — students never use official names
  lat, lng
  has_lost_and_found
  room, floor
  directions_text        # "first floor, past the elevators, on the left"
  hours
  contact_email, phone
  door_photo_url
  source                 # scraped | emailed | student_reported
  confidence, last_verified_at
```

`aliases` is load-bearing: nobody types the official building name, and search fails without it.

`source` and `confidence` exist because scraped data is stale by definition. A loser reporting "wrong room" drops confidence and returns that building to the email queue.

### 5.2 Acquisition

Per campus, once, at onboarding:

1. **Scrape first.** Agent crawls the .edu — building directories, facilities pages, campus map PDFs, department contacts. Most of this is already public. The agent is an ingestion pipeline; its output is a static table, and the runtime stays dumb and fast.
2. **Email only the gaps.** Scraping cuts ~60 emails to ~15, and the remaining ones are specific, which is what gets replies.

### 5.3 Automated email guardrails

Getting this wrong once means being blocked campus-wide with no recovery.

- Send from a dedicated subdomain, never the main domain. Reputation damage must not spread back.
- SPF, DKIM, and DMARC configured before the first send.
- Warm up volume: ~5/day rising. A cold domain blasting a single .edu is the exact pattern spam filters catch.
- Disclose that the message is automated and sign with the real product name. Do not invent a human sender.
- One email per building, at most one follow-up. Hard stop.
- A human reviews every reply before it is written to the drain table. Bad drain data sends people to the wrong room silently.
- Log every send and every reply.

### 5.4 What a lost person actually needs

Not a map. Indoor routing is an unsolved problem and campus maps are heterogeneous PDFs.

- "Baker Hall, Room 104 — first floor, past the elevators, on the left"
- Hours
- **A photo of the door** (does more work than any map)
- A Google Maps deep link for the outdoor walk

---

## 6. Location inference

The finder should never have to type a location.

### 6.1 Signals at submit

GPS coordinates, the photo, the timestamp. Browsers cannot read WiFi SSID — do not plan around it.

### 6.2 Pipeline

1. GPS narrows to candidate buildings using the `lat/lng` in the building table. On a dense campus that is 2-4 candidates, ranked by distance.
2. A vision model receives the photo plus the candidate list. Photos carry more location signal than expected: room placards, floor numbering, signage, wall color, carpet, window views, furniture. A visible "2-104" yields building and floor at once.
3. It returns a best guess, a confidence score, and the clue it used.

**Inference never blocks submit.** Submit returns instantly; inference runs after. Otherwise the whole 15-second budget goes to a model call.

### 6.3 UI

- **High confidence** — shown as a chip on the confirmation screen: "Baker Hall, 2nd floor — wrong?" Accept is the default; correcting is optional and most people never tap it.
- **Low confidence** — one dropdown, pre-sorted by GPS distance. A tap, never typing.
- **No GPS permission** — dropdown sorted by recent and popular buildings. Ask once, do not nag.

### 6.4 Store raw, derive location

```
sighting
  photo, timestamp
  gps_lat, gps_lng, gps_accuracy    # raw evidence, immutable
  inferred_building_id              # derived
  inferred_floor
  inference_confidence
  inference_source                  # gps | vision | user_corrected
```

Evidence and inference live in separate columns. When the prompt improves in month three, inference is re-run across every historical sighting and the whole corpus improves. Overwriting raw GPS with a guess loses that permanently.

`user_corrected` rows become the evaluation set.

### 6.5 Outdoor sightings

Quads, bike racks, parking lots, bus stops have no building. Allow a null building with GPS plus a short landmark string the model writes from the photo ("bench by the fountain, north quad"). Do not force everything into a building.

---

## 7. Social incentive

The finder is anonymous, which rules out points, badges, personal leaderboards, and streaks — all of them need identity. What survives:

1. **Bounded responsibility, not relief and not reward.** *Revised after research — see section 19.1.* The original framing was that people flee responsibility, so the product should remove it. The evidence points the other way: assigning a person a specific responsibility substantially increases helping. What people flee is responsibility that is **open-ended and ambiguous**, not responsibility as such.

   So the message is not "this isn't your problem." It is **"this is your whole job: one photo, then you're done."** A concrete task with a visible endpoint. Relief is delivered by the stopping rule, never named as an emotion.
2. **Close the loop.** "Your photo got a water bottle back to someone." Costs nothing, needs no account — stash the submission ID in localStorage and show the outcome on the next visit. Optionally, one field: text me when it's claimed.
3. **Building vs building leaderboard.** Anonymous by construction, and campus rivalry is free fuel. Put it on the poster. This is the one gamification mechanic that survives the constraints.
4. **Reciprocity framing.** "You've helped 3 people. Lose something and 2,000 are looking."
5. **Account after value, never before.** Post-submit: "save this to a profile?" They already have the dopamine; identity is cheap for them at that point.

The thing that fails: any mechanic requiring the finder to remember the product exists *before* they find something. They will not. The sticker and the muscle memory are the entire funnel.

---

## 8. Open questions

- **Loser search** — what is visible before a claim; how much detail is withheld to keep the verification challenge answerable only by the true owner.
- **Claim and verification** — question generation grounded in the photo, resistance to guessing and social engineering, number of attempts, what happens on failure.
- **Resolution** — what happens after verification passes; handoff mechanics; marking recovered.
- **Notifications** — notify-me-when-matched, match quality threshold.
- **Abuse** — anonymous submit throttling, junk photo rejection at submit, false claim rate limiting, PII in photos (wallets, IDs, prescription labels).
- **Cold start** — the only structural problem left. One campus, one building, seeded by hand.
- **Name** — TLTN is hard to say and hard to recall. Candidates: keep "Lost Things" as the spoken name, or a one-syllable mark.

---

## 9. Finder submit (decided)

### 9.1 Two entry points, one page

- **Untagged** — sticker, poster, or link. Lands on the shoot screen cold.
- **Tagged** — QR on the item itself opens the same finder page, pre-filled with the item's identity.

A tag scan already identifies the owner, so that path is shorter: the owner is notified immediately, and the photo becomes optional rather than required. The finder is never shown the owner's identity — only "the owner has been told."

### 9.2 Flow

1. **Shoot.** `<input type="file" capture="environment">` opens the camera directly. No install, no permission dialog.
2. **Auto-submit on capture.** The sighting is committed the moment the photo is taken. Nothing stands between the shutter and a saved record.
3. **Confirmation screen** — everything here is optional enrichment on an already-saved record:
   - Inferred location, with a *wrong?* affordance
   - In-place vs handed-in, as two large buttons
   - A conditional second-photo prompt, shown only when the vision model scores the first photo as low on distinguishing detail ("got a sticker or a scratch? one more shot")
   - Closure copy — "thank you for helping someone" (exact wording pending; see 9.5)
   - Optionally, quietly: "save this?" for an account. Never before this point.

The finder types nothing anywhere in the flow. Category, color, brand, and distinguishing marks are all derived from the photo.

### 9.3 Consequence of auto-submit: disposition defaults

If the finder walks away before tapping, the sighting exists with unknown disposition. **Default to in-place**, because in-place sightings decay and carry the drain fallback — the honest assumption, and the one whose failure mode is mild. Never default to handed-in; that asserts a fact about a bin that may be false.

### 9.4 Junk: store everything, decide later

Everything a finder submits goes into the database as-is. No quality scoring, no filtering, no hiding. Junk is a hypothetical problem right now, and building a scoring subsystem for a failure that has not happened is how the product gets slow and complicated before it gets used.

Revisit when junk is actually observed in the corpus, not before.

### 9.5 Confirmation copy

Resolved — see section 19.6 for the copy library and section 19.1 for the mechanism. The confirmation screen closes the obligation loop explicitly ("Done. You can keep going.") and only then offers the optional enrichment actions.

---

## 10. Clients

**Web is the finder surface, permanently.** A finder will never install an app to report someone else's water bottle. The web flow must stay complete and be the only thing a sticker or poster ever points to.

**Native iOS (Swift) is the loser and repeat-user surface.** What actually justifies it:

- Push notifications for notify-me-when-matched — the single strongest reason
- Account, search, and claim flows for people with a stake
- Faster repeat submits for the small set of high-frequency finders

Android follows later.

**Sequencing:** web first, and it covers 100% of the finder flow plus most of the loser flow. Native comes after there is supply worth being notified about — a push notification with an empty registry behind it is worse than no app.

---

## 11. Verification material

The challenge that gates a claim has to be answerable only by the true owner. That means the system needs facts the searcher cannot read off the search results. Two ways to get them, in preference order.

### 11.1 Preferred: the answer-key photo

The conditional second shot is a **hidden-side shot**, not a generic detail shot. Flip the bottle, open the lid, show the back — one photo, prompted with a specific instruction.

That photo is never displayed to anyone. It exists solely as the answer key.

With an answer key in hand, the front photo can be shown at full quality in search. The loser recognizes their item instantly, and seeing the front clearly is what makes them confident enough to claim.

Getting finders to take it is a copy and psychology problem, not a technical one. Pending research.

### 11.2 Fallback: redact the front photo

When only a front photo exists, distinguishing regions are detected at ingest and baked out of the displayed image. Those same regions become the challenge material.

**Redaction must be baked into a separate derived image file.** Never a CSS blur or an overlay on top of the original — anyone can open devtools, or request the original URL, and read straight through it. The original is stored privately and is never served to the search view.

**Only ask about regions that were successfully redacted.** If the model misses a sticker, that sticker is visible in the listing and a question about it verifies nothing. Deriving the question set from the redaction set keeps the two consistent by construction: whatever was hidden is exactly what can be asked.

One vision pass at ingest produces both the redaction mask and the challenge material.

### 11.3 Verification tiers

Sightings are not equally verifiable, and the claim flow should know which kind it is holding.

- **Strong** — has an answer-key photo. Full front photo shown. Challenge draws on hidden-side facts.
- **Weak** — front photo only. Redacted image shown. Challenge draws on redacted regions.

Weak-tier items warrant more caution at claim time: more questions, a higher passing bar, or a staged reveal. Exact policy pending, alongside the rest of the claim design.

---

## 12. Claim flow

### 12.1 Shape

1. **Gate** — account required. Open registration for now; no `.edu` restriction, because non-campus people should be able to see and use this. Revisit if abuse appears.
2. **Match** — the loser finds a candidate sighting in search and taps claim.
3. **Challenge** — free-response questions generated from the answer key (strong tier) or the redacted regions (weak tier).
4. **Judge** — a model grades the answers against ground truth. Graded, not binary: "frog sticker" matches "green frog decal on the side."
5. **Pass** — full location, drain info, hours, door photo, handoff instructions. Item marked claimed-pending.
6. **Close** — the loser feedback question: found it / not there / it had moved.

### 12.2 Question design

**Free response only.** Four multiple-choice options is a 25% coin flip; across a handful of accounts that brute-forces quickly. Free response has a large answer space.

**Two-stage question set.** The first question is a deliberate low-entropy screener — colour, rough size, category. It filters people who are obviously looking at the wrong item and gives the honest owner confidence to continue. It never decides the claim. The deciding questions come after and must be high-entropy: the generator rejects any question with a small plausible answer space.

**Neutral phrasing — the sharpest leak in the system.** "What's written on the back?" reveals that there *is* writing on the back, which is half the answer given away for free. Prompts must presuppose nothing: "describe the back." Same information gathered, nothing disclosed.

**Reuse the question set across attempts on the same item.** Counter-intuitive but correct: generating fresh questions on each retry leaks more of the answer key's structure with every attempt. Reusing the same questions leaks nothing new.

**Grade only after the full answer set is submitted.** *Added after research — see section 19.4.* Confirming answers one at a time turns the challenge into a twenty-questions game for anyone fishing, and hands an attacker a per-question oracle.

**Frame the check as protecting the claimant's property, not testing their honesty.** Same mechanism, entirely different emotional load. A rejection under the first frame is "the system does not have enough evidence yet"; under the second it is "the machine thinks you are lying about your own possessions."

**Two excellent questions beat three mediocre ones.** The objective is the minimum private evidence that keeps false claims acceptably rare while keeping false rejection of true owners very low.

### 12.3 Attempts and rate limits

- **3 attempts per item.** Enough for an honest owner who fumbles the first phrasing; not enough to enumerate a free-response answer space.
- **10 attempts per account per week**, across all items. Someone attempting fifteen items is fishing, not losing things.
- **Exponential cooldown between attempts on the same item** — immediate, then 1 min, then 5 min. Invisible to an honest owner, fatal to a script.
- **No outcome information is revealed on failure** — not the correct answer, not which question failed, not how close they were. *Refined after research — see section 19.4.* A **procedural** explanation leaks nothing and does most of the work of feeling fairly treated: "the check compares your answers against details deliberately hidden from the listing, and for security Stray never says which ones matched." Explain the process; withhold the evidence.
- Never display a confidence score. It has no user value and invites arguments about thresholds.
- Exhausting attempts routes to appeal, never to a dead end.

### 12.4 Appeal

Both the per-item and per-account limits need an appeal path — the honest owner who blanks must still get their property back.

Appeal accepts free text plus optional evidence. The strongest evidence is a **photo of the item from the claimant's own camera roll**, taken before the sighting timestamp — a picture of them using the bottle, with EXIF predating the find. Receipts and serial numbers also work.

Reviewed by a human. Initially that is the operator; later, building lost-and-found staff.

**The appeal must be the primary action on final failure, not a footnote link.** *Added after research — see section 19.4.* An appeal path that technically exists but is visually buried provides almost no procedural fairness. The final screen leads with "the automated check couldn't confirm this claim — that does not mean the item isn't yours," and the human-review button is the largest thing on it.

Every successful appeal after an automated rejection is high-value telemetry, not support volume: it is direct evidence that the gate is failing the overwhelmingly legitimate population it exists to protect.

A failed claim should always degrade to a route, not a wall: "we can't confirm it's yours, but here is the lost-and-found desk that has it." The owner still gets the item, through a person, with the friction they earned.

### 12.5 High-risk categories bypass verification entirely

Wallets, IDs, keys, phones, laptops, medication — anything carrying a name or granting access.

These do not get an AI challenge and do not get a location reveal. Detected at ingest from the photo, the finder's confirmation screen changes: instead of in-place / handed-in, it says **take this to Campus Safety**, and asks for where it was last seen.

The sighting is still recorded, so the owner can search and learn *that their wallet was found and is at Campus Safety*. No verification is needed, because the destination is a staffed desk that runs its own ID check. The system's entire job for these items is notification.

This removes the risk rather than managing it. Getting a water bottle wrong costs someone $30. Getting a wallet with a driver's license wrong is identity theft the platform facilitated.

### 12.6 Contested claims — deferred

Two people both pass on a generic item (black AirPods case, plain water bottle). Escalate to human review. Exact mechanics deferred until it actually happens.

---

## 13. Loser search

### 13.1 The primary object is a lost report, not a query

Most people search before anyone has found their item. A pure search box returns nothing, and they leave permanently. So the thing the loser creates is a **standing lost report** that persists and matches against future sightings. Search results are simply the instant view of that report.

The report is account-gated, but only at the end — see 13.4.

### 13.2 Interface

One screen. Near-empty, single prompt: *what are you looking for?* Multimodal input — freeform text and uploaded photos from the camera roll.

**Do not request device location on this screen.** *Revised after research — see section 19.8.* The loser's current position is close to useless: they are not standing where they lost the item. A typed or selected last-seen location is more informative and does not spend an OS permission prompt at the worst possible moment. GPS-first remains correct on the finder side, where the phone is physically at the sighting.

No filter dropdowns, no category pickers, no date selectors. Every one of those is derived by the model from what the person typed.

Results appear behind a staged search animation showing retrieval progress, then a ranked list of candidates with a short reason attached to each.

### 13.3 Retrieval: AI parses, code retrieves, AI reranks

The model never scans the database. Three stages:

1. **Parse** — freeform input plus any uploaded photo becomes a structured lost report: category, colour, brand, distinguishing marks, building guesses, date range, GPS.
2. **Retrieve** — deterministic code generates candidates from the structured report. SQL filters on building set, date window, and category; vector similarity over image embeddings and text embeddings. Cheap, bounded, no model in the loop. Produces roughly the top 50.
3. **Rerank** — the model reranks those candidates with reasoning and returns an ordered list, each with a short justification.

Ranking preferences the reranker is given: handed-in above left-in-place, since bin items are actually retrievable; recency as a tiebreak on similar scores.

**A relevance floor, applied after ranking.** Nearest-neighbour search always returns its top
N, however poor the match. Without a floor, a search for something the campus has never seen
comes back with a dozen confident-looking wrong answers, and the empty state — the screen
that converts a failed search into a standing report — can never render at all. Results
below `POLICY.weakMatchThreshold` are dropped, and dropping them all is the correct answer:
the report keeps watching, and a real sighting reaches the person later.

### 13.4 Progressive gating

- **Search and browse** — open, no account.
- **Saving the report and receiving notifications** — account required.
- **Claiming** — account required.

The account request lands after the person has seen results and has a reason to want them.

### 13.5 The same pipeline runs in both directions

A saved lost report re-runs against every new sighting as it arrives. One retrieval pipeline, two triggers: on demand when the loser searches, and on insert when a finder submits. That is the notification engine — no separate matching system.

### 13.6 Empty state

The most-viewed screen in the product. *Substantially revised after research — see section 19.3.*

**Retention is the wrong frame. Subscription to a future event is the right one.** The goal is not to keep this person in the app. It is to keep **their report** in the system and keep **them reachable**. A person who leaves and does not reopen Stray for three days has not churned, provided Stray can summon them the instant a real candidate arrives.

This has a sharp corollary: **encouraging repeat checking is actively harmful.** It delivers repeated disappointment with no new information. Never ship "check back tomorrow."

The screen answers four questions in order:

1. **What happened?** "No match yet."
2. **Can this change?** "New sightings can appear after you search."
3. **Do I have to keep checking?** "No — Stray can keep checking for you."
4. **What now?** Save the report.

The state transition must be real, not rhetorical: the query genuinely becomes a standing report matched against future sightings. That is what makes "not yet" a fact rather than a consolation.

Notification permission is asked **after** the person opts into watching, with its own rationale screen — not as an unexplained OS prompt stacked on top of the disappointment. If push is denied, fall back to email rather than silently keeping an unreachable report.

The drain fallback still belongs here: "custodial takes found items to Baker 104, open until 5."

Success event for this screen is `empty search → active report → reachable user`. Not second session.

### 13.7 Result cards

One card per **item**, not per sighting — a single bottle with three sightings is one card with a movement chain inside, never three near-identical results.

Card shows: photo (front, or redacted for weak-tier), category, building, age, and a disposition badge — *in a bin* / *left in place* / *stale*. Never the exact location.

### 13.8 Retention and recovered items

Nothing is deleted. In-place sightings decay in ranking and gain a stale badge but stay visible with their age; items resurface weeks later and the movement chain needs the history.

Recovered items stay visible briefly, marked recovered, then hide. This stops several people hunting an item that is already home, and visible recoveries are the best available proof the system works.

---

## 14. Model database access

The model gets **typed tool functions**, not SQL generation:

```
search_sightings(building?, date_range?, category?, text?, image_embedding?, limit)
get_item(item_id)
get_building(building_id)
```

It can call them repeatedly — search, inspect results, refine, search again. Agentic retrieval, which is where models are strongest, and it covers everything raw database access was wanted for.

Reasons not to generate SQL: unbounded table scans on a whim, and prompt injection through finder-supplied content, which lands in the model's context by design. Typed tools give the same capability with a bounded blast radius.

---

## 15. Reverse matching and notifications

### 15.1 Scale, first

One campus: roughly 30 sightings/day against 500-2,000 open lost reports. That is ~60,000 comparisons a day, each a single-digit-millisecond ANN lookup with pgvector and an HNSW index. This is not a scale problem and should not be designed as one.

### 15.2 The funnel, on each new sighting

1. **SQL prefilter** — same campus, report still open, sighting timestamp inside the report's date window, compatible category. Removes roughly 95% at no cost.
2. **One ANN query** — embed the sighting once, search against stored lost-report embeddings, take top-K by cosine distance.
3. **Threshold cut** — anything below the bar drops silently.
4. **Model confirms survivors** — typically 0-3 reports, never the full set.

The enabling detail: **embed the lost report at creation time and store the vector.** Reverse matching then becomes one ANN query per sighting, perfectly symmetric to forward search — same index, same embeddings, both directions.

Model cost per new sighting is 0-3 calls, and most sightings cost nothing.

### 15.3 Notification policy

This matters more than the matching does.

- **Strong match** — email immediately. This is the moment the product works.
- **Weak matches** — batched into a daily digest.

Never notify on every weak hit. Three false alarms and people filter the mail permanently — and once that channel is dead there is no way to reach a loser who has stopped actively looking, which is the entire purpose of the standing report.

Two guards: never re-notify the same report/item pair, and drop reports out of the index as soon as they are fulfilled or closed.

---

## 16. Resolution

### 16.1 What a pass reveals

Everything at once, no staging: full location, drain info, hours, door photo, walking directions.

### 16.2 Verification persists

Once someone verifies against an item, they own that item's record permanently. Future sightings of the same object auto-notify them with no second challenge.

This is what makes the movement chain useful: a bottle verified on a bench Tuesday and re-sighted in a bin Thursday notifies the owner immediately, instead of asking them to prove ownership of their own bottle twice.

### 16.3 A claim resolves the item, not the sighting

Every sighting in the cluster resolves together. Otherwise the same object keeps surfacing in other people's searches.

### 16.4 Closing the loop

After a pass the item sits in `claimed_pending`. Whether the person actually retrieved it is unknown, and the only source of truth is asking them. Three exits:

| Signal | State | Effect |
|---|---|---|
| "found it" | `recovered` | finder notified, leaderboard increments, item hidden |
| "not there" | `reopened` | drain fallback surfaces, see 16.5 |
| silence, 7 days | `closed_unknown` | item returns to search, **not counted as a recovery** |

The last row carries the weight. If silence auto-counts as success, the leaderboard inflates, finders are told their photo helped someone when it may not have, and the single number that demonstrates the system works becomes one nobody trusts. Return the item to search and do not claim the win — the record staying live costs nothing, and disputes can be addressed if they ever actually appear.

Asked roughly two hours after the reveal — one push or email, three buttons, never a form.

`claimed_pending` also times out at 7 days back to searchable, so an item is never locked by someone who never went to collect it.

### 16.5 Pass, then the item is gone

Common with stale in-place sightings. On "not there," the item reopens but stays **reserved to that claimant for ~3 days**, with the drain fallback shown, before returning to general search. They have already proven ownership; nobody else should be racing them for it.

### 16.6 What the finder sees

One line, no identities in either direction: *"your photo got a water bottle back to someone."*

That is the entire finder-side reward, and per section 7 it is the right one.

### 16.7 The recovery flywheel

The submit-time signup ask is weak. The finder has no investment, has just done something for a stranger, and wants to leave. The most that ask should ever get is an optional email field.

**The recovery moment is where conversion actually happens.** Someone has just got their property back — maximum goodwill — and they already have an account, because claiming was gated. So it is a toggle, not a signup:

> "You got this back because someone took 10 seconds. Want to know when you've done the same for someone?"

Recovered losers are the strongest finder cohort available: they have personally experienced the payoff, they already know the flow exists, and reciprocity framing lands hardest on them specifically. They are also the population that justifies the native app, since push notifications only make sense for people with a reason to want them.

**The loop: lose something → recover it → commit to a cue-response → make the first finder submission → see proof it mattered → contributor.**

*Revised after research — see section 19.5.* Three corrections to the original version:

**The ask is a cue-response plan, not an identity.** "Become a finder" is an identity aspiration and people do not follow through on those. "**If I see something clearly left behind, I open Stray and take one photo**" is a trigger paired to a response, which is the form with actual evidence behind it.

**The weak link is memory, not motivation.** The person will encounter their next lost jacket five weeks later while thinking about something else. This is a prospective-memory problem, not a habit-formation problem — habits need repetition in stable contexts, and this cue is rare, irregular, and unpredictable. Offer a home-screen shortcut at the moment of commitment, and rely on distributed physical signage to re-trigger the intention in the moment.

**Split the ask across two moments.** At recovery, ask for the cue-response commitment. After their **first finder submission**, offer the impact receipt: "if this sighting helps someone get their item back, want to know?" Recognition works after a first contribution, not before it.

Expect a single-digit relative lift in helping propensity, not a large fraction of recovered owners becoming regular finders. **The flywheel is an accelerant, not an engine.**

### 16.8 Finder identity tiers

None of these are gated; each is offered after the value has been delivered.

1. **Anonymous** — localStorage token. Sees the outcome on returning to the same device.
2. **Anonymous + email** — one optional field post-submit. Receives exactly one email.
3. **Account** — full history, personal stats, push notifications.

### 16.9 Lost-and-found desk integration

Deferred. For now the person walks up and asks. Desk-side tooling is a real feature later.

---

## 17. Name

**Stray.** One syllable, sayable, warm — a stray item comes home. Works as an imperative on a sticker and fits the physical tag merch.

Exact domain and Instagram handle likely need a variant (`stray.app`, `getstray`, `straycampus`, or similar). Neither has been checked yet. Resolve before printing any stickers, since the sticker is the entire funnel.

---

## 18. Seeding and distribution

Operator-side work, handled outside the product. The system stays agnostic to how sightings arrive — a bin photographed by the operator during launch and a photo submitted by a passing student produce identical sighting records, with no special-case path for either.

Worth noting for whoever runs a launch: campus lost-and-found bins already hold 50-200 unclaimed items, so loser-side inventory can exist before a single external finder participates.

Success metric is **recovery rate**, not signups. Signups without recoveries is the failure mode that resembles success for about six weeks.

---

## 19. Research findings

Two independent deep-research reviews, one on finder motivation and one on loser retention, AI verification, and the helped-to-helper flywheel. Source prompts in `research/`. Findings below are ordered by how much they changed the design.

Everything here is a mechanism with field evidence behind it, not a claim that specific wording will win a test. Where a finding is an extrapolation, it is labelled.

### 19.1 Bounded responsibility, not removed responsibility

The original hypothesis — people flee responsibility, so remove it — is substantially right about the barrier and wrong about the remedy.

Assigning a specific responsibility **increases** helping. In Zwirner and Raihani's UK field experiment, directly asking a passerby to help pick up dropped cards raised helping from 21.4% to 47.1%. Older field work found that explicitly asking someone to watch a stranger's property made later intervention far more likely.

What people avoid is responsibility that is open-ended and ambiguous. DellaVigna, List and Malmendier's door-to-door experiment and Andreoni, Rao and Trachtman's solicitation study both show people actively avoiding situations where they anticipate feeling obligated — genuine prosocial motive coexisting with avoidance of unbounded asks.

The proposition is therefore:

> **"This is your whole job: one photo. Then you're done."**

Relief is delivered by the stopping rule. It is never named as an emotion. "Don't feel guilty — discharge your responsibility in seconds" activates precisely the pressure that drives avoidance. "No need to move it" does the same work without naming a moral failure.

### 19.2 Reassurance backfires, and moral messaging does little

Hung et al. (2025) ran a lost-wallet field experiment over a QR-and-messaging channel — structurally the closest published analogue to Stray. Two results:

- Messages emphasising civic responsibility or altruistic concern produced **no significant improvement** in reporting.
- A message intended to **reassure people about safety reduced engagement**, apparently by making scam risk salient.

Consequences:

- The sticker never says "this QR is safe" or anything like it. Trust is communicated structurally — university visual identity, a recognisable domain, HTTPS, no login, no permission requests that are not indispensable.
- Do not attempt to compensate for a friction-heavy flow with stronger moral copy. In that experiment communication architecture swamped moral messaging entirely.

### 19.3 The empty state is a subscription, not a retention problem

The single most useful reframe in either report:

> **Retention is the wrong metaphor for the empty state. Subscription to a future event is the right one.**

Stray does not need the person retained. It needs the **report** retained and the **person reachable**. Leaving after an empty result is entirely rational when the system has no current evidence; it only becomes a failure if Stray cannot summon them later.

Corollary: prompting repeat checking is actively harmful — repeated disappointment, no new information. Sweeny and colleagues' work on awaiting uncertain news shows prolonged unresolved uncertainty is not benign simply because hope remains possible. So the design goal is not maximum hope. It is:

> **"Recovery remains possible, and you don't have to think about it until something changes."**

Notification timing: no experiment gives a portable effect size for asking after a disappointing result versus after a positive one, but the empty state is a genuinely strong **value context** — the person has just learned that future matches can occur while they are away. Platform guidance from both Apple and Android favours contextual permission requests. So: opt into watching first, then a separate rationale screen, then the OS prompt. Never the raw prompt on top of the disappointment.

Once enough data exists, learn a **sighting-arrival hazard curve** per category and campus context — how often a match first appears at 0-6h, 6-24h, 1-3d, 3-7d. Until then, never state anything like "most items show up within three days."

### 19.4 Verification can be explained without being leaked

The earlier assumption — no explanation is possible, since explaining leaks the answer — is only half right.

**Outcome-feature explanations leak** ("your answer about the sticker was wrong"). **Procedural explanations do not**, and they carry most of the perceived fairness:

> "The check compares your answers against identifying details that were deliberately hidden from the listing. For security, Stray never reveals which answers matched."

Yurrita et al. (2023), 267 participants in an algorithmic loan-decision study, found that explanations improved perceived **informational** fairness and that **contestability** improved perceived **procedural** fairness. Merely asserting that human oversight existed showed no independent effect. Kizilcec (2016) adds the boundary condition: more transparency is not monotonically better, so explain the process rather than piling on detail.

Algorithm aversion is the wrong simplification. People often over-weight algorithmic advice on objective numerical tasks (Logg, Minson and Moore 2019) while resisting machines that judge morality, identity, or their individual circumstances (Bigman and Gray; Longoni, Bonezzi and Morewedge). An ownership check is nominally objective but a rejection is identity-adjacent — it sounds like "the system does not believe you." Hence the protective framing in 12.2.

Design rules that follow:

- **Plain disclosure, low anthropomorphism.** "Stray uses an automated ownership check" — not "our AI will determine whether you're really the owner," and emphatically not a named bot persona. The morally sensitive part of the interaction is the implication that some mind is judging the claimant. *(Anti-persona recommendation is an extrapolation; no direct evidence on anthropomorphised lost-property denials exists.)*
- **State the protective motive.** Consumers attribute service automation to cost-cutting, which worsens their evaluation. Saying the check exists so a stranger cannot use the listing to take the item names the true purpose.
- **Grade only after the full answer set.** Per-question feedback is an oracle for anyone fishing.
- **Give voice without giving the answer.** Allow "I don't remember this detail" and an "add context" field. Do not force someone to invent an answer.
- **Show progress plainly** (`1 of 3`), not a chat interface.
- **Never show a confidence score.**
- **Make human appeal the primary action on final failure.**

Do not pursue effort justification. The classic Aronson and Mills severe-initiation result transports very badly to mandatory security friction between a distressed owner and their own property. They already value the object — they own it. Any satisfaction should come from a different realisation: *someone who didn't own this wouldn't have got through either.* That is security reassurance, not effort justification.

### 19.5 The flywheel is prospective memory, not gratitude

Gratitude and prosociality are genuinely linked — Ma, Tunney and Ferguson's meta-analysis of 91 studies and 18,342 participants found r = .374 — but the qualifier matters: effects are stronger for **direct** reciprocity toward the benefactor than for **indirect** reciprocity toward a third party, which is exactly the pathway Stray depends on.

Worse, Gray, Ward and Norton's five experiments on anonymous upstream reciprocity found that **greed propagated more reliably than generosity**. Positive pay-it-forward chains were limited, and related work found them transient rather than self-sustaining. The naive flywheel does not survive this.

What partially rescues it is a 2026 preprint by Strahringer, Pruess and Riemer analysing 21 million Stack Overflow questions with matched difference-in-differences survival models: receiving an answer was associated with roughly a **5.8% increase in the rate of subsequently helping someone else**, about **9% among users with under one week of tenure**, and statistically null for six-year veterans. Observational, not randomised, and the mechanism cannot be identified — but structurally it is very close to Stray, and the newcomer concentration is exactly the recovered-loser case.

So: real, small, newcomer-weighted. **Accelerant, not engine.**

The binding constraint is not motivation. It is remembering. Lally et al. (2010) show habit formation depends on repetition in a stable context; Stray's cue is rare, irregular, unpredictable, weeks apart, and location-varying. The right literature is **prospective memory** — Chen et al. (2015), 36 comparisons, found implementation intentions produced d = .445 in healthy young adults, rising to d = .590 with verbal-plus-imagery encoding.

Hence the cue-response ask rather than an identity ask, the home-screen shortcut, and distributed physical signage as environmental re-triggering.

Timing: ask **immediately after the person confirms "found it"** — not when verification passes, not when the location appears. That is when the benefit becomes real. But place the ask visually *after* the moment of completion, not between the good news and the feeling of it. Chuan, Kessler and Milkman (2018) found reciprocity decays with delay in an 18,000-solicitation hospital field study, which supports asking soon without specifying an optimal minute.

Keep the **human benefactor causally visible**: "someone you'll probably never meet took a few seconds to post this." Not "Stray found your item," which credits the software. The Stack Overflow authors specifically speculate that replacing visible human help with AI assistance may weaken the reciprocity mechanism.

After the first finder submission, offer the impact receipt. Gallus (2017) randomised purely symbolic awards to newcomer Wikipedia contributors and found a sizeable, persistent retention increase — recognition works after a first contribution, not as recruitment.

### 19.6 Copy library

Mechanism confidence, not wording confidence. Test the architecture-sized differences; do not test adjectives (see 19.9).

**Sticker / poster — first production candidate:**

> **See something left behind?**
> **Snap it — no need to move it.**
> One photo can help its owner find it.
> **[QR] Anonymous · about 10 sec**

Line by line: the first identifies the **situational cue** rather than the organisation ("Stray Campus Lost & Found" teaches a brand, not a trigger). The second gives the **atomic action and the stopping rule**. The third supplies **efficacy**, so a trivially easy act does not look symbolic. The fourth handles friction objections without demanding that anyone read a paragraph.

Prefer "**left behind**" to "lost" — it does not require the passerby to resolve the ambiguity before acting. Prefer "**snap**" or "**log**" to "report," which sounds institutional and responsibility-creating. Only claim "10 seconds" once telemetry shows median completion comfortably beats it; a violated low-friction promise is worse than no promise.

**Finder confirmation:**

> **Done. You can keep going.**

Then, visually secondary and explicitly optional: left it here / took it to lost & found; the conditional hidden-side photo; and, only when the desk is genuinely close, "lost & found is about 1 minute away if you're already headed that way."

Later, on success: "**Your photo helped this get back to its owner.**" Never "you earned 50 points and became a Campus Hero" — the first teaches efficacy, the second converts a clean prosocial act into a status system.

**Loser empty state:**

> ## No match yet.
> New sightings can appear after you search. Save this report and Stray will keep checking, so you don't have to.
>
> **Keep watching**

Then, separately:

> ## Know when this changes.
> Turn on match alerts and Stray can bring you back when a new candidate appears.
>
> **Turn on match alerts**

**Claim challenge, opening:**

> ## A quick ownership check
> Some identifying details were hidden from this listing so another person can't use them to claim the item.
>
> Stray's automated check will ask about two or three of those details before showing pickup information. If it can't confirm your claim, you can ask a person to review it.

**Claim failure, non-final:**

> ## Not confirmed yet.
> The ownership check couldn't confirm this claim from those answers. For security, Stray can't show which details matched.
>
> **2 tries left**

**Claim failure, final:**

> ## The automated check couldn't confirm this claim.
> That does not mean the item isn't yours. A person can review your answers and any extra context you add. The hidden details will stay private.
>
> **[Ask for human review]**

**Recovery:**

> ## Found it.
> Glad it made it back.
>
> Someone you'll probably never meet took a few seconds to post it for you.
>
> **Next time you spot something left behind, take one Stray photo.**
> **[I'm in]**

Then the prospective-memory aid:

> **If I see something clearly left behind on campus, I'll open Stray and post one photo.**
> **[Add Stray to Home Screen]**

Then, after their first finder submission:

> **If this sighting helps someone get their item back, want to know?**

### 19.7 What to avoid

| Avoid | Why |
|---|---|
| "Do the right thing. Don't walk past." | Guilt and social pressure produce compliance among the engaged **and** active avoidance among everyone else. A poster is free to ignore. |
| "Someone is desperately searching for this right now." | The identifiable-victim effect performed poorly in Maier et al.'s (2023) preregistered high-powered replication, with evidence of publication bias in the prior literature. It is also often untrue. "This belongs to someone" is truthful and does the same job. |
| "Everyone here logs lost items." | Never invent a descriptive norm. If the real behaviour is rare, a truthful version teaches the wrong norm and a false one is dishonest. Add social proof only once the true number is impressive. |
| Watching eyes, CCTV motifs, "someone is watching" | A replication-crisis casualty; Rotella et al. (2021) failed to reproduce the effect. Also contradicts the anonymous design. |
| "This QR is safe / not a scam" | Directly contradicted by Hung et al. (2025), where reassurance reduced engagement. |
| "Take found items to the desk" as primary CTA | Reinstates the open-ended time cost the product exists to remove. |
| "Leave it where it is" as primary CTA | The opposite error — may cannibalise people who would have carried a valuable item to a desk. Logging is primary; leave-versus-carry is secondary and post-commit. |
| Any mandatory field before commit | Category, second photo, status, email, or location form each convert a one-action promise into a workflow. |
| Points, streaks, leaderboards, public badges | Add fraud and status incentives plus identity friction. Public token support can substitute for substantive help (Kristofferson et al. 2014). |
| "Be a hero." | No reason to invoke heroic identity for a deliberately trivial act. |
| "Don't give up" / "come back tomorrow" / "try again later" | The first two manufacture confidence the system does not have; the latter two hand the monitoring burden back to a stressed person. |
| "Wrong answer" / "claim rejected" / "AI confidence: 43%" / "suspicious claim" | None is needed to protect the item; all imply a verdict on the claimant. |
| Signage only at the lost-and-found desk | By then the finder has already paid the detour cost the product exists to eliminate. |

### 19.8 Other findings that changed decisions

**The bystander effect here is a companion effect.** In the same UK field experiment, people walking alone helped 42.7% of the time; people walking with a companion, 20.2%. The authors attribute this to attention and the social cost of making a companion stop, not classic diffusion of responsibility. Students move in groups, so signage must land in a single glance and the action must be completable without breaking stride or conversation.

**Owner harm drives returns, not finder gain.** Cohn, Maréchal, Tannenbaum and Zünd (2019) delivered over 17,000 wallets across 40 countries. Reporting rose from roughly 46% with no money to 61% with money to 72% with substantially more — the opposite of what surveyed economists and laypeople predicted. A key in the wallet, worthless to the finder but painful for the owner to lose, raised reporting by about 9.2 points. The design objective that follows:

> **Maximise perceived owner benefit per unit of perceived finder responsibility.**

Important limitation: that study **hands** the wallet to an employee and explicitly transfers responsibility. It is strong evidence that people will incur costs for an absent stranger once an object is in their care, and poor evidence about whether students spontaneously stop for an ambiguous object.

**Anonymity is partly protective.** Observability does raise prosocial behaviour, but the meta-analytic effect is small (Bradley, Lawrence and Ferguson 2018, r = .141, 134 effects, ~800,000 observations), and field effects were smaller than lab ones. Meanwhile Kristofferson, White and Peloza (2014) found that **public** token gestures can substitute for later meaningful help by satisfying an image motive, whereas **private** ones increase subsequent action through consistency with self-image. Stray is private by construction, which is the favourable side of that.

**Substitution risk is real but is not moral licensing.** A finder who would have walked to the desk may reasonably decide the photo solved enough of the problem — two actions satisfying overlapping goals, no subconscious licensing required. No literature answers the exact counterfactual, so it must become one of Stray's first field experiments. The mitigation is already in the design: commit the sighting **before** presenting any choice, then offer the desk upgrade only when the desk is close, with the distance stated. A desk eight minutes away reminds people why they did not want responsibility.

**Ambiguity, not laziness, may be the real barrier.** A bottle on a bench carries no instruction and no evidence that it is lost. "Maybe the owner is in the bathroom. Maybe the jacket is saving a seat." Doing nothing is often considerate. Lost letters return at roughly 50% precisely because a stamped addressed envelope contains its own interpretation and its own instruction. Stray solves the movement problem; it does not automatically solve the **classification** problem. Copy should permit uncertainty — "something that *looks* left behind" — rather than requiring the finder to declare an item lost.

**The loser's current location is near-useless.** They are not standing where they lost the thing. Do not spend an OS permission prompt on it up front; ask for last-seen location in the report instead. GPS-first remains correct on the finder side.

**Encode location in the QR wherever possible.** A code beside "Library 3F West" can open the camera with the location already attached, removing a permission prompt, a map pin, and a building selection.

### 19.9 Measurement

**A single campus can detect architecture-sized effects and cannot detect copy nuance.** At α = .05 and 80% power for two proportions: 5% → 10% needs about 435 opportunities per arm; 5% → 8% needs about 1,060; 10% → 20% needs about 200; 50% → 55% needs about 1,565. Clustering by building or day increases all of these. Do not spend early traffic on comparing slogans.

**Impressions are the wrong denominator for finder-side tests.** You rarely know how many people saw both a sign and a plausibly lost object. The clean method is a **seeded-object field experiment**, run with campus permission: place standardised benign objects in preselected locations for defined windows, randomise the sign or copy condition by location-day, and measure whether a sighting occurs before the research team retrieves the object. Do not seed anything expensive-looking or likely to trigger a security response.

**The first factorial worth running** is relief × efficacy on the sticker:

|  | No efficacy line | Efficacy line |
|---|---|---|
| **No relief line** | "See something left behind? Log it." | "See something left behind? One photo can help its owner find it." |
| **Relief line** | "See something left behind? Snap it — no need to move it." | "See something left behind? Snap it — no need to move it. One photo can help its owner find it." |

If relief dominates, the bounded-responsibility model holds. If efficacy dominates, people doubted the micro-action mattered. If both are needed, the model in 19.1 is right. If neither matters and camera-first does, this is a transaction-cost product rather than a motivation product.

**Metrics that sit above retention:**

- `P(saved active report | no initial match)` — empty-to-active rate
- `P(reachable | active report)`
- `P(item captured within t)` — the binding constraint
- `P(true item surfaces as candidate | captured)`
- `P(pass | legitimate claimant)`, including appeal reversals
- `P("found it" | verification pass)`
- `P(first finder submission within 30/60/90d | confirmed recovery)`
- Time-to-capture curves by category and building

The north-star finder metric is **not sightings**. It is closer to *verified recoveries per 1,000 genuine unattended-object opportunities*. An interface can log an impressive volume of bottles while producing no additional recoveries at all.

**Do not optimise the flywheel on button clicks.** "I'm in" is not a finder. The real funnel is `recovered → accepted intention → opportunity encountered → opportunity noticed as a cue → Stray opened → sighting submitted`, and Stray observes only the first and last stages. A 2% later-finder rate is uninterpretable without some estimate of opportunity exposure. The cheapest fix is not an A/B test: ask recovered users weeks later whether they saw anything that looked lost, and separate *never encountered* from *forgot Stray* from *remembered but chose not to act*.

### 19.10 The launch gate

Before optimising any copy, establish that this is empirically true on the launch campus:

> **A meaningful fraction of items people report lost eventually produce a relevant Stray sighting.**

Measure it from lost reports, not from aggregate finder submissions. Then decompose the misses:

| Miss category | Problem class |
|---|---|
| No sighting ever entered Stray | Supply |
| Sighting entered, retrieval failed to surface it | Search / ML |
| Candidate surfaced, owner ignored the notification | Reachability / UX |
| Owner claimed, automated verification rejected them | Gatekeeper |
| Owner passed, item was gone on arrival | Operational handoff |

Only the third is an empty-state retention problem. If most misses are category one, copy work is rearranging furniture.

### 19.11 Parked: the supply-side recommendation

Both reports independently concluded, from unrelated literatures, that **spontaneous passersby cannot be the primary supply side**, and both recommended a backbone of people who encounter lost property routinely — RAs, library and student-centre staff, gym and event staff, departmental front desks, custodial teams, student employees — with student finders layered on top. Report A notes that the lost-wallet evidence applies directly to institutional employees and not at all to strangers walking past ambiguous objects.

**Deliberately parked.** The current build targets student finders only. Recorded here because it was the strongest convergent signal across both reviews, and it is the first thing to revisit if supply is thin at launch.

---

## 20. Implementation

Built. Next.js App Router, TypeScript, raw parameterised SQL against Postgres with pgvector.

### 20.1 Runs with nothing configured

With no environment at all, Stray uses an embedded PGlite database at `./.stray-data` and a
deterministic mock model layer. Neither is a stub: the mock produces hashed bag-of-words
embeddings, so retrieval ranking genuinely works, and grading really does compare answers
against the answer key. What it cannot do is look at a photograph, which is why the seed
data carries its own descriptions.

`DATABASE_URL` switches to real Postgres; `AI_GATEWAY_API_KEY` switches to real models. Any
individual model call that fails falls back to the mock rather than taking the request down —
a model outage should degrade ranking, not the product.

PGlite holds its directory in a single process. The driver claims it with a lockfile beside
the directory, so a script run against a live dev server gets a sentence explaining the
conflict rather than a wasm abort that can corrupt the data.

### 20.2 Structure

| Path | Holds |
|---|---|
| `lib/db/schema.sql` | the whole data model, commented against this document |
| `lib/matching.ts` | retrieval, in both directions — the same pipeline serves search and reverse matching |
| `lib/ai/` | typed model interface, real implementation, deterministic mock |
| `lib/copy.ts` | every user-facing string |
| `lib/policy.ts` | attempt limits, thresholds, decay, high-risk categories |
| `app/f/` | finder: shoot, then confirm |
| `app/search/` | loser: one prompt, staged retrieval, results or the empty state |
| `app/claim/`, `app/resolved/` | ownership check, then recovery and the pay-it-forward ask |
| `app/stickers` | printable QR sheet, one per building |
| `scripts/` | `push`, `seed`, `sweep`, `smoke`, `e2e` |

`lib/copy.ts` exists because the wording in section 19.6 is a research output. Scattering it
through components makes it impossible to see what the product says, or to change a framing
decision without hunting for every instance.

### 20.3 The test suite

`npm test` resets the database, reseeds, builds, and runs six suites in order. They assert
the things that would actually be wrong, not that requests returned 200.

| Suite | Covers |
|---|---|
| `risk` | risk classification, pure — 25 high-risk and 18 ordinary categories, plus empty input |
| `e2e` | the happy path both sides, finder submit through confirmed recovery |
| `e2e2` | branches the happy path avoids — late hidden-side photo, claim exhaustion, appeal, disposition defaults |
| `e2e3` | the "wasn't there" reservation, checked from a second account |
| `e2e4` | time-based sweeper behaviour, against the database with the server stopped |
| `e2e5` | the movement chain — clustering, and notifying a past verifier on re-sighting |
| `e2e6` | what the pages render, including the empty state and the absence of leaks |

The load-bearing assertions:

- a finder submit returns a saved sighting before any model call
- enrichment lands out of band and infers a building with the finder typing nothing
- **no high-risk item is ever offered as a claimable candidate**
- the challenge opens with a screener, and no question presupposes its own answer
- **a plausible guesser is refused, and the refusal reveals nothing** — not which answers
  matched, not a score, not the grader's note
- three wrong attempts route to human appeal rather than a wall
- the true owner passes and receives the full reveal at once
- **a reserved item is invisible and unclaimable to everyone except its claimant**
- silence expires a claim back to search and is **never counted as a recovery**
- two photos of one object become one item, and a later sighting reaches whoever verified it
- the empty state renders, says "not yet", and nowhere tells anyone to check back tomorrow

Suites mutate seeded data, so they are only meaningful from a clean fixture — which is why
`npm test` owns the reset rather than assuming one. PGlite holds its directory in a single
process, so the server is stopped before the database-level suite runs.

### 20.4 What testing changed

Five defects surfaced only once paths that had never executed were forced to run. All are
recorded here because each one was invisible in review and would have been invisible in
production too.

**The empty state could never render.** Retrieval returned its top N by vector distance with
no relevance floor, so a search for an object the campus had never seen came back with a
dozen results at 0.56-0.60 confidence. The threshold already existed in `POLICY` and was
applied only to reverse matching. The most-viewed screen in the design was unreachable, and
losers were shown confident wrong answers instead. Fixed in `rankCandidates`, where both
directions share it.

**The reservation was written but never read.** After a "wasn't there" report the item
reopens reserved to that claimant for a few days (16.5). Both search and the claim endpoint
ignored `reserved_for`, so a stranger could race someone who had already proved ownership.
The field, the write, and the expiry sweep all existed; nothing consumed them.

**Claimed items could not accumulate sightings.** Clustering excluded anything in
`claimed_pending`, so a later sighting of the same object started a new item and could never
reach the person who had verified it — breaking the permanent-verification guarantee in 16.2
outright. Only a `recovered` item is genuinely finished; something resembling it after that
is a different object.

**`riskLevel()` matched substrings.** "head**phone**s" and "ear**phone**s" contain "phone",
and "**id**ea book" contains "id", so ordinary property was classified high-risk, routed to
Campus Safety, and removed from search entirely. This is the worst failure shape in the
system: nobody reports a bug about an item they never saw. Now matches whole words, with a
mutation-tested check — the old logic fails 7 of the current assertions.

**Dark mode redefined only the body colours.** Every component references the theme tokens,
and the dark block left them at their light values, so borders glowed and muted text sat at
near-zero contrast. Tokens now carry both palettes under the same names, which removed every
`dark:` override rather than adding more.

The pattern across the first three is the same one this document warns about in the GRUG
sense: machinery that was built, is correct, and has no caller. It is worth assuming more of
it exists.

### 20.5 Deliberately not built

Each has a reason earlier in this document.

- **Desk-side tooling** for lost-and-found staff (16.9)
- **Contested claims** — two people passing on a generic item (12.6)
- **Junk filtering** — everything is stored unfiltered until junk is actually observed (9.4)
- **Real photo storage** — files go to `.stray-data/uploads`; `lib/storage.ts` needs swapping
  for blob storage before deploying anywhere with an ephemeral filesystem
- **Real notification delivery** — notifications are written and rendered in-app; no email or
  push transport is wired up
- **The staff supply backbone** (19.11), parked at the product owner's direction

### 20.6 The first thing to do with it

Not copy tuning. The launch gate in 19.10: confirm on a real campus that a meaningful
fraction of reported-lost items eventually produce a sighting at all, measured from lost
reports rather than from finder volume. If most misses turn out to be "nothing ever entered
the database", every screen in here is rearranging furniture.
