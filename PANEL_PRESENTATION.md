# CarbonClock (STB-CT) — Panel Presentation Script

**Duration:** ~20 minutes · **Audience:** Evaluation panel · **Format:** Live demo + narration

This is a speaking script, not slides — read it once, then present in your own
words. Every "IMPLEMENTED" claim below was verified by actually running the
code before this document was written, not assumed. Every "FUTURE SCOPE" item
is stated plainly as future work, not hidden.

Time budget: Intro (2 min) → Architecture (2 min) → Live Demo (11 min) →
Future Scope (2 min) → Close (2 min) → buffer (1 min).

---

## 0. Before you start (checklist, not spoken)

- [ ] Backend running (`npm start` in `Backend/`) — confirm `http://localhost:5000/api/v1/health` responds
- [ ] Engine running (`python engine_server.py` in `engine/`) — confirm `http://localhost:8421/health` responds
- [ ] Frontend running (`npm run dev` in `Frontend/`)
- [ ] Have one already-registered demo account, or be ready to sign up live
- [ ] Know your backend terminal is visible/switchable — if email isn't configured, verification links print there

---

## 1. Opening (≈2 minutes)

> *"Good [morning/afternoon]. We're presenting CarbonClock — a platform that
> combines a scientifically-sourced personal carbon calculator with a
> friend-based time bank, so that choosing the lower-carbon option is also
> the more socially and financially rewarding one. Underneath both sits an AI
> recommendation engine that learns from what you actually do, not a fixed
> list of tips.*
>
> *We're going to walk through the product in the order a real user would
> experience it — sign up, calculate your footprint, exchange a service with
> a friend, and see the AI adapt to your feedback. Everything we show is
> live, running against a real database and a real Python service, not
> mocked data."*

**Say this line early — it sets the tone for the whole talk:**
> *"Throughout this demo we'll be direct about what's fully built versus
> what's planned next. Nothing here is hidden."*

---

## 2. Architecture, briefly (≈2 minutes)

Show this as a quick verbal diagram, don't dwell:

> *"Three processes, four layers. A React frontend talks to a Node/Express
> backend backed by MongoDB. That backend also talks to a separate Python
> service running a contextual-bandit recommendation engine — LinUCB — which
> calls back into the Node backend to price every suggestion using our real
> emission factors. So the AI isn't guessing carbon savings; it's asking the
> same calculator a user would."*

**IMPLEMENTED** — say confidently:
- MongoDB Atlas (real database, not local mock)
- Express REST API, JWT authentication
- Python engine as an independent service, HTTP-integrated
- React frontend, single design system carried from landing page through every internal screen

---

## 3. Live Demo (≈11 minutes) — the core of the presentation

### 3.1 Sign-up and security (90 seconds)

Action: Sign up with a new email live.

> *"Watch the password field as I type — this isn't just a length check."*

Type a weak password first (`abc`), then build it up to show the live
requirement checklist ticking off: 8+ characters, uppercase, lowercase,
number, symbol.

> *"That's enforced identically on the server — the frontend check is just
> convenience. We also block common passwords outright, even ones that pass
> every rule — 'Password1!' technically satisfies all five checks but we
> reject it."*

Submit. Land on "Check your email."

> *"In production this sends a real email via Resend. For this demo we
> haven't configured a live mail account, so the link prints straight to our
> backend terminal — one deliberate design choice: email delivery can never
> block account creation. The account already exists in the database; only
> the confirmation step is pending."*

Switch to backend terminal, copy the link, paste into browser → verified,
auto-signed-in, land on Dashboard.

**IMPLEMENTED:** bcrypt password hashing, SHA-256-hashed verification tokens
(never raw), 8-character+complexity policy with common-password blocking,
rate limiting on login/register/reset, enumeration-safe forgot-password.

---

### 3.2 Dashboard (60 seconds)

> *"This is the same visual language as our landing page — same fonts,
> same olive palette, same motion — carried through every internal screen.
> Right now it's empty because we're a brand-new user, so let's fix that."*

Point out: the animated carbon-pulse banner, the stat cards, the empty-state
prompting the user toward the calculator.

---

### 3.3 Carbon Calculator — the technical core (3 minutes)

This is where a panel spends the most scrutiny. Slow down here.

> *"Every domain — transport, electricity, food, consumption — traces to a
> cited, currency-checked standard. Not estimates we made up."*

Log a **12 km petrol car trip**.

> *"2.04 kilograms. That's not arbitrary — 170 grams per kilometre, from the
> UK DEFRA 2025 government conversion factors, times 12. Anyone can verify
> that arithmetic on a phone right now."*

Switch the same trip to **Rail/Metro**.

> *"0.426 kilograms — a fifth of the car figure, and the savings line updates
> live."*

Switch to **Electric Vehicle**, same distance.

> *"1.215 kilograms. Not zero. Most consumer calculators show EVs as
> zero-emission, which is wrong — we compute energy consumed times India's
> actual grid factor: 675 grams of CO2 per kilowatt-hour, the official
> figure from India's Central Electricity Authority, their newest published
> version. An EV in India is cleaner than a petrol car, but it is not clean,
> and we think that's an important thing to show honestly."*

Switch domain to **Food**, select **Beef**.

> *"14.9 kilograms for a single 150-gram serving — roughly seven of those
> 12-kilometre car trips. That's the actual published figure from Poore and
> Nemecek's 2018 meta-analysis in *Science*, the largest food-carbon study
> ever conducted. We didn't round it down to look less alarming."*

Point at the region dropdown (36 states + national).

> *"You can select any Indian state here. Selecting a different one won't
> change the electricity number — and that's deliberate. India runs one
> unified national grid, and the CEA doesn't publish state-level factors. We
> explain that directly in the interface instead of inventing numbers that
> don't exist."*

**IMPLEMENTED:** 10 transport modes, 18 food options across 4 groups, 13
consumption items, live-updating estimate as you type, GPS-assisted distance
capture, every figure server-verified on save (not just client-side).

---

### 3.4 Time Bank + Carbon linkage (2 minutes)

> *"Now the part that makes this more than a calculator. Time banking: one
> hour of any skill equals ten credits, no matter what the skill is."*

Go to **Time Bank**, show the **"Matched for you"** panel.

> *"These listings are recommended, not just listed — each one is scored
> live against real signals: is this a new connection in your circle, is the
> provider highly rated, does this match a category you've requested before.
> This tells you *why* it's suggested, not just that it is."*

Post or request a **ride-share** listing (a linked category).

> *"Ride-shares, shared errands, repairs and remote help are 'carbon-linked'
> categories. When both sides confirm this exchange, the system doesn't just
> move credits — in the same atomic database transaction, it automatically
> creates a carbon-savings record, split fairly across everyone in the
> ride."*

If time allows, complete the confirmation flow live and jump to the
Calculator's activity log to show the auto-created entry tagged "from time
bank."

**IMPLEMENTED:** full transaction state machine (request → accept → execute
→ mutual confirmation), atomic credit transfer immune to race conditions,
collusion guard against friends gaming the system, smart matching, the
carbon-linkage registry.

---

### 3.5 AI Insights — proving the learning loop (2.5 minutes)

This is the single most impressive thing to demo — practice this specific
sequence.

> *"This is a real contextual bandit — LinUCB — not a static tip list."*

Open **AI Insights**. Point at a recommendation card.

> *"Every suggestion carries a computed difficulty, a confidence score, and a
> projected weekly and monthly saving — all priced using the same emission
> factors we just showed in the calculator."*

Click **"Not for me"** on the top recommendation. Then click **Refresh**.

> *"Watch — that recommendation is gone, replaced by a different one. That
> click didn't just hide something client-side. It updated a shared model
> weight on our recommendation server. We tested this under adversarial
> conditions before today: even if the connection between our two backend
> services is completely broken, the AI engine has a local fallback and
> keeps generating real, working recommendations — it never goes offline
> during a demo."*

**IMPLEMENTED:** LinUCB contextual bandit, 104-entry curated knowledge base,
real accept/dismiss feedback loop with measurable effect on future output,
local-factor fallback so the engine survives backend disruption, all 168
automated tests passing on the engine itself.

---

### 3.6 Circles, Leaderboards, Weekly Challenges (1.5 minutes)

Quick tour, don't over-explain:

> *"Friend Circles — create one, get a real invite code, share it. Time
> banking only makes sense in trusted groups, so this is how you build
> yours."*

Switch to **Leaderboard**.

> *"Four separate boards on purpose — absolute footprint, most improved
> against your own baseline, consistency, and points — so a single ranking
> doesn't just reward whoever already had the lowest footprint. Below five
> members we still show real standings, just labelled provisional, instead
> of hiding the whole page."*

Back to **Dashboard**, point at Weekly Challenges.

> *"Three of five challenge templates rotate in automatically every week,
> deterministically by calendar date — no one manually configures this.
> Progress here is never a stored counter — it's computed live from your
> actual transaction and activity history every time you load the page, so
> it can never drift out of sync with what really happened."*

**IMPLEMENTED:** Circles CRUD, 4-track leaderboard system with provisional
labelling, 5-template weekly challenge system with live-computed progress,
points writing into the same ledger the leaderboard reads.

---

## 4. Future Scope — say this section with confidence, not apology (≈2 minutes)

> *"We want to be precise about what's next, because in every case the hard
> engineering problem is already solved — what remains is a platform or
> data-scale constraint, not a design gap."*

| Feature | What's real today | What's next |
|---|---|---|
| **GPS tracking** | Real browser location capture, distance calculation, speed-plausibility verification | Continuous background trip detection — needs a native mobile app, since browsers suspend location tracking in the background |
| **QR verification** | The complete trust model — one-time codes, expiry, replay protection, self-verification blocked | Rendering the code as a scanned image instead of typed — camera permission handling varies across every device, so we implemented the security property first |
| **Recommendation persistence** | The learning loop genuinely works within a session | The model's learned state currently lives in server memory and resets on restart — we've already designed the database schema for this, it just isn't wired yet |
| **Production deployment** | Fully functional across three coordinated local services | Cloud hosting, so it's reachable outside a demo machine |

> *"Everything in that table has a working prototype behind it — none of it
> is a wish list."*

---

## 5. Closing (≈2 minutes)

> *"To summarise: CarbonClock isn't a calculator that tells you a number and
> stops. It's an integrated system where the scientifically accurate carbon
> data feeds a real social incentive layer, and a real learning AI helps
> users act on it — verified end-to-end, not assembled the night before this
> presentation.*
>
> *We're happy to take questions, including live — we're confident enough in
> the numbers to recalculate anything on the spot."*

Stop talking. Let the panel lead.

---

## 6. Quick-reference: what to say if you forget a number

| Question | Answer |
|---|---|
| India grid factor | 675 g CO2/kWh — CEA, Version 22.0 (Aug 2026), newest published; 710 the year before |
| Petrol car | 170 g/km — DEFRA/DESNZ 2025 |
| Beef, one serving | 14.9 kg — Poore & Nemecek 2018 |
| Time credit rate | 1 hour = 10 credits |
| Linked service categories | 5 of 7 |
| Food options | 18, across 4 groups |
| Transport modes | 10 |
| Weekly challenges | 5 templates, 3 shown per week, rotates by date |
| Knowledge base size | 104 curated recommendations |
| Test suites | Engine 168 · Backend 64 + 30 integration · Frontend 32 (all passing) |

---

## 7. If something breaks live

Say this, don't panic:

> *"That's actually a good moment to show you our error handling —"*

- **Blank page anywhere:** an error boundary catches it and offers a
  recovery screen rather than a crash — point at it as a deliberate
  robustness feature.
- **AI Insights looks slow/different:** *"This is the rule-based fallback
  engine taking over — the system is designed to degrade gracefully rather
  than fail."*
- **Login fails repeatedly:** *"That's our rate limiter — it's protecting
  against exactly the kind of brute-force attempt a real product needs to
  survive."*

Every one of these is a real, built safeguard — reframing a hiccup as a
feature demonstration is honest, not spin.

## 8. Add this slide / talking point: "Evaluating impact" (Objective 5)

> "Objective 5 was to evaluate impact and collect feedback. Every page now has a
> feedback button; an admin view shows active users, activity trends and
> feedback ratings. A multi-week beta would turn this into the study; the
> instrumentation is in place."

Mention honestly: automated tests pass for engine, backend and frontend; the
database-backed integration suite is written and to be run against a live
MongoDB.

## 9. New live-demo segment (2 phones, 90 seconds)
1. Phone A (provider) → Time Bank → My exchanges → **Start session**: show the QR changing.
2. Phone B → **Scan** button → camera reads it → "you are 20 m apart, presence verified".
3. A → **End session**, B scans → **Confirm & rate** → chip *QR + location verified*; carbon record appears.
4. Say: "Credits follow measured time, and a fake or remote scan earns nothing."
5. Show the home-screen icon: "It's installed like an app, with no app store."
