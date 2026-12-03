# CarbonClock (STB-CT) — Status, Gaps & Finish Plan
*Updated Sat 28 Nov 2026 · Deadline: Mon 30 Nov · Source of truth: your original proposal (a4.pdf, March 2026) + everything we built since*

**Status: all planned work in §5 is finished. What remains is deployment (follow DEPLOY.md) and what I could not verify (see §6).**

---

## Latest (28 Nov, round 3)
Every non-CAD proposal item is implemented. This round added:
- **Brand:** real clock logo everywhere (tap = refresh), Noto Sans, calmer greens.
- **India data:** CEA v22.0 grid factor (675 g/kWh), regional-grid labels, IST throughout.
- **Automatic readings:** electricity bill and bus/metro ticket scanning (on-device OCR, single use).
- **Credit safety:** escrow, credit statement, dispute desk, anti-spam and ring detection.
- **Fixes and pipeline:** campus-Wi-Fi sign-in fix, CI pipeline.

Full details and feature audit: **VERIFICATION_AND_CHANGES.md, Part B**.

---

## 0. The blocking bug — found and fixed

**Symptom:** after sign-in (or sign-up) the dashboard never opened; only the landing page worked.

**Root cause (reproduced in a real browser, exact error `Cannot read properties of null (reading 'savedKg')`):**
`Dashboard.jsx` rendered `<CarbonPulse savedKg={data.savedKg} …>` inside its *loading* branch, where `data` is still `null`. The first render threw, the ErrorBoundary caught it, and every user hit the error screen. It came from an edit that added the animated banner in the wrong place. The banner was also missing from the loaded view.

**Fix:** removed it from the loading branch and placed it in the loaded view with safe defaults. Verified: old build → crash reproduced; new build → dashboard, banner, stats cards, weekly challenges and chart all render. All 9 authenticated routes load without a crash.

**Second, related risk fixed:** accounts created *before* email-verification existed have no `isVerified` field, so login would reject them (`EMAIL_NOT_VERIFIED`). A boot-time migration (`grandfatherLegacyUsers`) now marks them verified once.

**Also fixed:** the top navigation wrapped onto two rows at laptop widths (1024–1366 px). It is now a single, aligned row.

> What I could not do: boot a real MongoDB here (the binary download host is blocked in my sandbox). The dashboard test used a mock API with the real response shapes. Backend logic is verified by code loading + syntax checks; database-backed tests are written to run on your machine (see §5).

---

## 1. What I understand the project to be

One product, two halves that feed each other:

- **Time Bank** — friends exchange services; 1 hour = 10 credits; request → accept → deliver → *mutual confirmation* → atomic credit transfer; collusion guard; ratings.
- **Carbon tracking** — transport / electricity / food / consumption with cited factors (DEFRA 2025, CEA v21, Poore & Nemecek); **5 of 7 service categories auto-create a carbon record** when a transaction completes (the "integration" that makes the two halves one system).
- **Gamification** — points ledger, badges, 4 friend-group leaderboards, weekly challenges.
- **Intelligence** — Python LinUCB contextual-bandit engine for personalised recommendations, with a rule-based fallback.
- **Stack** — React/Vite · Node/Express · MongoDB Atlas · Python engine (3 services to deploy).

---

## 2. Proposal vs. build — objective by objective

| # | Proposal says | Status | Notes |
|---|---|---|---|
| **O1** Friend-based time credit system | earn/store/spend credits; many categories; mutual confirmation; history + reputation | ✅ **Done** | Ratings stored; marketplace doesn't yet *display* provider rating prominently (small UI gap) |
| **O1+** Smart matching (Gantt Phase 3) | matching algorithm | ✅ **Done** | Weighted scorer, "Best matches" panel |
| **O2** Multi-domain carbon tracking | transport/electricity/food; standard formulas; dashboards; compare over time | ✅ **Done** | 12-month series, by-domain breakdown. *Comparison against friends* not shown on dashboard |
| **O3** Transport tracking & verification | public vs private; distance×mode; validation; privacy | ✅ **Done (28 Nov)** | Live GPS trip recording with server-side distance/speed/spoof analysis; camera QR scanning (rotating HMAC codes) for Time Bank sessions and shared rides with location co-check. See VERIFICATION_AND_CHANGES.md. Remaining future scope: transit-ticket/operator verification, smart-meter import |
| **O3** EV handling + region adjustment | register EV, regional grid factor | ✅ **Done** | CEA v22.0 (675 g/kWh, FY 2025-26); all 36 states/UTs tagged with their regional grid; EV checkbox fixed |
| **O4** Gamification | points, badges, leaderboards, friend-group competition, challenges | ✅ **Done** | 5-member "provisional" rule handled; weekly challenges live |
| **O5** Evaluate performance & user impact | track participation; analyse behaviour change; performance; **collect feedback** | ✅ **Built** | In-app feedback widget (1–5 stars + category + comment), admin-only analytics page (`/admin`: active users, activity & transaction trends, feedback summary) for emails listed in `ADMIN_EMAILS`. Not done: a formal load test |
| Method §1 | friend networks of **5–50** users | ✅ | Groups, invite codes, 50-member cap enforced, <5 = provisional leaderboard |
| Method §3 | hybrid manual + **API-based** inputs (distance, environmental data) | ✅ | GPS trips, electricity-bill OCR, ticket OCR; plus manual entry. Smart-meter/transit APIs = future scope |
| Method §7 | real-time unified processing | ✅ | Event-driven after-commit listeners |
| Method §9 | evaluation & feedback | ✅ | Same as O5 |
| Phase 6 | **Unit & integration testing**, performance optimisation, **deployment & beta launch** | ✅ Prepared | Backend 53 unit tests, frontend 27, engine 166 — all passing. Integration suite written but unrun here. Code-splitting, compressed images, helmet/compression done. Deployment pack + DEPLOY.md ready; the actual deploy is yours to do |

**Net:** All five objectives are implemented. The 28 Nov architecture pass added GPS + QR verification, anti-cheating rules, an installable mobile app (PWA) and engine fixes — see VERIFICATION_AND_CHANGES.md.

---

## 3. Things we built that the proposal never asked for (use in your defence)

Email verification + password reset · password policy & rate limiting · collusion guard · 72-h confirmation timeout · append-only carbon ledger with reversals · scientific-factor provenance · LinUCB engine with graceful fallback · weekly challenges · ErrorBoundary + skeleton loading · branded design system matching the landing page.

---

## 4. Defects & mistakes review

**Fixed earlier (confirmed in history):** bare `react-router` imports · one-manual-activity-only (index `$exists`→`$type` + migration) · engine "offline" after logging carbon · invisible chart · stale frontend emission factors · understated food factors · leaderboard hidden under 5 members · email failure blocking signup · `/contact` unreachable · duplicate dashboard buttons · matches→modal field mismatch · design mismatch with landing page.

**Found this session:**

| Severity | Issue | Status |
|---|---|---|
| 🔴 Blocker | Dashboard crash on every login (null `data`) | ✅ Fixed + verified |
| 🔴 High | Legacy accounts locked out by verification | ✅ Fixed (migration) |
| 🟠 Med | Nav wraps to 2 rows at laptop width | ✅ Fixed |
| 🟠 Med | Profile EV checkbox ignored the saved value (API never returned `ownsEV`) | ✅ Fixed |
| 🟠 Med | Rate limiter is per-process memory and `trust proxy` unset → behind Render/Vercel every user shares one IP | ✅ Fixed (`trust proxy`); limiter is still per-process — fine for one API instance |
| 🟠 Med | No `helmet`/compression → weak security headers | ✅ Fixed (helmet + compression) |
| 🟠 Med | Engine learning state lost on restart; free hosts sleep | ✅ Fixed: signed snapshots saved to Mongo and restored on boot; engine now requires `X-Engine-Secret`; fallback still prevents "offline" |
| 🟡 Low | Avatars stored on local disk (ephemeral on most hosts) | Open (documented): fine for demo, move to cloud storage post-deadline |
| 🟡 Low | Uploaded logos are 1–2 MB PNGs (slow first paint) | ✅ Resized to 480 px |
| 🟡 Low | JS bundle 630 kB (one chunk) | ✅ Lazy routes; main chunk 564 kB (185 kB gzip) |
| 🔐 Action for you | The dev `ENGINE_SHARED_SECRET` was pasted in chat | **Generate a new one for production** (DEPLOY.md shows how) |

I cannot see the specific "mistakes you mentioned earlier" beyond what is in our history; the list above is every one I can trace. If one is missing, tell me and I will add it.

---

## 5. Finish plan — result

1. ✅ Dashboard fix + legacy accounts + nav
2. ✅ Correctness/security: EV checkbox, 50-member cap (was already enforced), trust-proxy, helmet, compression, CORS, production env validation
3. ✅ Objective 5: feedback widget + admin analytics
4. ✅ Tests: backend unit (53), frontend incl. regression for the dashboard crash (27), engine (166), DB-backed integration suite (written)
5. ✅ Deployment pack: three `.env.example`, Dockerfiles, `render.yaml`, `vercel.json`, **DEPLOY.md** for a first-time deployer
6. ✅ Docs updated and project zip rebuilt

**Deployment:** MongoDB Atlas (free M0) + Render (Node API + Python engine) + Vercel (React). Free Render services sleep when idle; DEPLOY.md has the keep-awake step for demo day.

---

## 6. What I could not verify (be honest about it in the viva)

- **Integration tests** (`npm run test:integration`) need a MongoDB replica set; my sandbox blocks the binary download. Run them on your laptop once.
- **Admin analytics aggregation** (`$dateTrunc`, needs MongoDB ≥ 5.0 — Atlas M0 is fine) has not run against a real database.
- **Dockerfiles and `render.yaml`** were not built here. Render/Vercel will be their first real build, so expect to fix a typo or two.
- **Email to arbitrary users** needs a verified domain on Resend; the free sender only reaches the account owner.
- A cold-start user sees about one engine suggestion until they log more activity.
