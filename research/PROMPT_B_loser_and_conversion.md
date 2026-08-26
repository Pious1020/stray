# Deep Research Prompt B — Retention through failure, trust in an AI gatekeeper, and converting the helped into helpers

## Your role

You are researching human behavior to inform the design of a real product. I need mechanisms, evidence, and concrete recommendations — not a literature summary. Where the evidence is contested, poorly replicated, or has failed to replicate, say so explicitly. Where you are extrapolating, label it.

Roam. The most useful findings will probably come from literatures I have not thought to name below. Follow them.

## The product

A campus lost-and-found network called Stray.

**Finder side:** a stranger sees an unattended object, photographs it on a web page in under fifteen seconds, anonymously and unpaid, and walks away. That sighting enters a database.

**Loser side**, which this prompt is about:

1. Someone realizes they have lost something. They open Stray to a near-empty screen with one prompt: *what are you looking for?* They type freely, may upload a photo of their own item from their camera roll, and location access is requested up front.
2. An AI parses that into a structured lost report. Retrieval runs. A staged search animation plays. A ranked list of candidate items comes back, each with a short reason.
3. **Most of the time, nothing matches** — because most people search before anyone has found their item. This empty result is the most-viewed screen in the product.
4. If they do find a candidate, they claim it. An AI asks two to three free-response questions generated from details the listing does not show — the hidden side of the object, what is inside it, marks that were deliberately redacted from the displayed photo. The AI grades the answers.
5. On a pass, they get the exact location, the building's lost-and-found details, hours, a photo of the door, and directions.
6. Roughly two hours later, one notification asks: did you get it? Found it / not there / it had moved.
7. On a fail, nothing is revealed — not the right answer, not which question failed, not how close they were. Three attempts per item, then an appeal path to a human.

Free. No fee, no ads. Account required to save a report and to claim, not to search.

## The three questions that matter

### Question 1 — Surviving the empty result

Most first searches return nothing. The person is stressed, has just lost something, and gets nothing. If they leave and never come back, the product dies quietly, because their item may well be found three days later.

The screen needs to convert a failed search into: a saved standing report, notification permission, and a genuine intention to return.

- What is known about persistence and abandonment after an unsuccessful first use of a tool, particularly under stress or loss?
- How should an empty result be framed so it reads as *ongoing* rather than *failed*? Is there real evidence behind the difference, or is this folk wisdom?
- What is the psychology of hope and uncertainty in searching for something lost? Does maintained hope increase or decrease return likelihood? Is there a point where sustaining hope becomes cruel or counterproductive?
- Notification permission: what does the evidence say about the timing and framing of the ask? Is the moment of disappointment a good or terrible time to ask? Does permission priming help, and how much?
- What is known about how people behave in the hours and days after losing a possession — the emotional arc, when they give up, what they do instead? Is there a specific window where re-engagement works and outside which it does not?

### Question 2 — Being judged by an AI, and being denied by one

To get their own property back, a person must answer questions posed by an AI and be judged by it. If they fail, they are told nothing about why. That is an unusual and potentially humiliating experience, and it is applied to someone who is, in the overwhelming majority of cases, telling the truth.

- What does the algorithm-aversion literature say about people accepting adverse decisions from an automated system versus a human? How does it change when the decision concerns their own property, identity, or honesty?
- Procedural justice: what makes people accept an unfavorable outcome as legitimate? How much of that survives when no explanation can be given, since explaining would leak the answer? Is there a way to feel fair while disclosing nothing?
- How does being *asked to prove ownership of your own possession* land emotionally? Is there evidence from insurance claims, police property recovery, airline baggage claims, unclaimed-property offices, or pawn-shop and secondhand-market verification?
- Should the AI's role be disclosed plainly, softened, anthropomorphized, or made deliberately mechanical? What does the evidence say about disclosure of automated decision-making and its effect on trust and on compliance?
- Does answering a challenge about your own object create ownership feeling, investment, or satisfaction — or only friction? Is there an effort-justification effect available here, or is that wishful thinking?
- Three attempts, then nothing. How should exhausting your attempts be communicated so the person uses the appeal route rather than leaving angry?

### Question 3 — Converting the rescued into rescuers

This is the flywheel I most want validated or killed.

A person has just recovered a lost possession because an anonymous stranger spent ten seconds photographing it. They already have an account. At that exact moment — maximum goodwill — I ask them to become a finder themselves.

> "You got this back because someone took 10 seconds. Want to know when you've done the same for someone?"

- What is the evidence on gratitude producing prosocial behavior toward third parties — upstream or generalized reciprocity — as opposed to reciprocation toward the specific benefactor? How strong is the effect, and how long does it last?
- Is the immediate moment of relief actually the optimal ask, or is there a better delay? What does the evidence say about the timing of a request following a benefit received?
- Pay-it-forward chains: what sustains them, what breaks them, and how much of that literature is robust?
- Does the anonymity of the original benefactor strengthen or weaken the generalized-reciprocity effect? There is no one to repay, which may focus the impulse outward — or may dissipate it entirely.
- The behavior I want is triggered by an *external cue in the physical world* — seeing an unattended object — days or weeks after the person opted in. What does the habit-formation and cue-based-behavior literature say about establishing a response to a rare, unpredictable, environmentally-triggered opportunity? This seems genuinely hard and I want a realistic assessment.
- Peak-end rule: what should the final moment of the recovery experience be, to maximize both retention and the likelihood of the person telling other people?
- Is there evidence on people who have been helped becoming reliably better helpers in the same system? Which platforms and mutual-aid systems have this dynamic working, and what did they do?

## Adjacent domains — please roam

Do not limit yourself to the framings above. Candidates worth checking, and please find your own:

- Blood donation recruitment and lapsed-donor reactivation
- Organ donor registration defaults and framings
- Missing-persons and missing-pet networks — these are structurally close and emotionally louder
- Airline baggage recovery and the psychology of the claims process
- Insurance claims: proving loss, being doubted, procedural fairness
- Fraud-prevention friction in banking and marketplaces, where honest users get caught by verification
- Content-moderation appeals, and how people react to opaque automated denial
- Marketplace and mutual-aid trust systems: Buy Nothing, Freecycle, Couchsurfing, BlaBlaCar, Craigslist
- Wikipedia and OpenStreetMap contributor onboarding, especially reader-to-editor conversion
- Search-and-rescue and citizen-search volunteering
- Notification fatigue and permission economics in mobile products

## What I want back

1. **A model of the loser's emotional arc**, from realizing the loss through either recovery or giving up, with the specific intervention points marked.
2. **Concrete copy.** At least eight variants for the empty-result screen, at least six for the claim-failure message, and at least six for the recovery-moment conversion ask. Name the mechanism behind each and your confidence in it.
3. **A verdict on the flywheel** in Question 3 — is converting recovered losers into finders supported by evidence, or is it a plausible-sounding idea that the literature does not back? If it is weak, what is the stronger alternative?
4. **The verification experience**, designed. How to make an AI ownership challenge feel fair, non-accusatory, and even satisfying, while disclosing nothing on failure.
5. **A ranked list of testable predictions**, ordered by expected effect size and cost to run, with honest notes on what is undetectable at small campus sample sizes.
6. **The strongest argument that this fails.** The most likely version, in my own estimation: people search once, find nothing, and never return, and no amount of copy fixes that because the underlying rate of matches is simply too low early on. Tell me whether the evidence supports that fear, and what — if anything — actually works against it.

## Constraints on your answer

- Cite specific studies with authors and years. Distinguish field experiments from lab studies from surveys, and weight them accordingly.
- Flag pre-replication-crisis findings that have since been questioned. Five solid results beat thirty shaky ones.
- Where the literature is silent, say so and reason from first principles, clearly labeled.
- Do not soften. If something I have described is likely to fail, say it plainly and say why.
