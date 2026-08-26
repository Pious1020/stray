# Deep Research Prompt A — Why a stranger stops for someone else's lost property

## Your role

You are researching human behavior to inform the design of a real product. I need mechanisms, evidence, and concrete recommendations — not a literature summary. Where the evidence is contested, replicated poorly, or has failed to replicate, say so explicitly. Where you are extrapolating beyond the evidence, label it.

Roam. The most useful findings will probably come from literatures I have not thought to name below. Follow them.

## The product

A campus lost-and-found network called Stray.

Someone walking through a building sees an unattended object — a water bottle on a bench, a jacket over a chair, a set of headphones on a library desk. They take out their phone, open a web page (no app install, no account, no login), photograph the object, and the sighting is committed instantly. On the confirmation screen they may optionally tap whether they left it in place or carried it to the building's lost-and-found, and may optionally take a second photo of the item's hidden side.

Meanwhile, the person who lost the object searches the system, describes what they lost, answers a small number of AI-generated questions that only the true owner could answer, and is then given the exact location.

The finder is **anonymous by design**, receives **no payment**, and the entire interaction is targeted at **under 15 seconds**. Paying finders was considered and rejected: it creates an incentive to remove items from existing lost-and-found bins in order to re-log them for a payout.

The finder's only possible reward is a message, later, saying their photo helped return something — and they will only see it if they return to the same device or opt into an email.

## The core question

**What actually makes an ordinary person stop for ten seconds to help a stranger they will never meet, in a low-stakes, low-visibility, uncompensated situation — and what copy, framing, and interaction design maximizes that?**

My current working hypothesis, which I want you to test rather than confirm:

> People genuinely want to help when they see a lost object, but the perceived cost is not the ten seconds — it is *becoming responsible for the object*. Picking it up means carrying it, detouring to a desk, ten minutes gone. Facing that cost, they walk past and feel mildly bad. The product's real offering is a **third option**: discharge the responsibility in fifteen seconds and keep walking. If that is right, the copy should sell **relief**, not reward.

Tell me if this hypothesis is well-supported, partially supported, or wrong. If it is wrong, what is the better model?

## Specific questions

### Bystander behavior and found property
- What does the field-experimental literature on returning lost property actually show? The lost-letter technique and the large multi-country lost-wallet field experiments are obvious starting points — what are their real findings, their limits, and their replication status? What surprised researchers?
- How does the *type* of object change helping behavior — value, personal-ness, identifiability of the owner, apparent cost of loss to the owner?
- Does the presence of other people increase or decrease the likelihood of someone acting on a lost object? Does the classic diffusion-of-responsibility result hold in this specific context, or is it different when the "victim" is absent?
- Does a *visible tag or marking* on an object change behavior toward it?

### Cost, friction, and the shape of the ask
- What is known about the relationship between perceived time cost and prosocial action at very small magnitudes? Is there a threshold effect, and where is it?
- Does offering a *lower-effort* alternative to a costly prosocial act increase total helping, or does it cannibalize the higher-effort act? In this product, does letting someone photograph a bottle in place reduce the number of people who would otherwise have carried it to a desk? This is a real design risk and I want to know how worried to be.
- Does moral self-licensing apply — does the easy action inoculate people against the harder one?

### Motivation, payment, and crowding out
- What is the evidence on monetary incentives crowding out intrinsic prosocial motivation? How robust is it, and under what conditions does payment help rather than hurt?
- Given payment is off the table, what non-monetary motivators have the strongest field evidence in comparable contexts?
- Is warm-glow / impure-altruism the right frame here, or is something else doing more of the work?

### Anonymity vs. observability
- Prosocial behavior is generally strongly increased by being observed. This product is deliberately anonymous and largely unobserved. How much am I giving up, and is there any way to recover the observability effect without adding identity friction?
- What is known about anonymous prosocial behavior online — what sustains it where it exists?

### Copy, framing, and norms
- Descriptive norms vs. injunctive norms in messaging: which performs better for a one-shot micro-helping act by a stranger? What does the field-experiment evidence actually support here, including where it has failed to replicate?
- The identifiable-victim effect: the loser here is anonymous and unknown. Does making them concrete ("someone is looking for this right now") outperform abstraction, and what are the limits and the risks of fabricated specificity?
- What framings should be actively avoided? What backfires — guilt, obligation, moralizing, gamification, over-thanking?
- Is closure or completion doing anything here — does an unfinished, unresolved situation create its own pull to act?

### Physical signage
Most of the funnel is a printed sticker or poster on a wall that someone reads while walking past.
- What is known about what makes a call-to-action on physical signage actually get acted on in the moment, especially in public and semi-public institutional spaces?
- How much does the object of the ask need to be present for the sign to work? A sign near a bin is not where things get lost.
- Anything from public-health, littering, recycling, hand-hygiene, or campus-safety signage interventions that transfers?

### Adjacent domains — please roam
Look for transferable evidence in domains I have not named. Some candidates, but do not limit yourself: blood and organ donation, Wikipedia editing, OpenStreetMap and citizen-science contribution, mutual aid and Buy Nothing groups, Freecycle, Nextdoor, litter-picking and community cleanup, hitchhiking and ride-giving norms, tip-jar and honesty-box behavior, "pay it forward" chains, neighborhood watch, and the volunteer-recruitment literature generally.

What consistently makes strangers do small unpaid things for other strangers, and what consistently kills it?

## What I want back

1. **A model of the finder's decision** in the ten seconds between noticing an object and either acting or walking on. What are the actual decision points, and which are the intervention targets?
2. **A verdict on my relief-not-reward hypothesis**, with reasoning.
3. **Concrete copy.** Give me at least eight candidate variants for the sticker/poster call-to-action, and at least eight for the post-submission confirmation screen. For each, name the mechanism it relies on and your confidence in it.
4. **What to avoid**, specifically, with reasons.
5. **A ranked list of testable predictions** — things I could A/B test on a small campus population, ordered by expected effect size and cheapness to run. Be honest about what will and will not be detectable at small sample sizes.
6. **The strongest argument that this whole approach fails** — the finder-side motivation is simply not there, the behavior does not sustain, and here is what the evidence says would happen instead.

## Constraints on your answer

- Cite specific studies with authors and years. Distinguish field experiments from lab studies from surveys, and weight them accordingly.
- Flag anything from the pre-replication-crisis social psychology canon that has since been questioned. I would rather have five solid findings than thirty shaky ones.
- Where the literature is silent, say so and reason from first principles — clearly labeled as such.
- Do not soften. If a design decision I have described is likely wrong, say it plainly and say why.
