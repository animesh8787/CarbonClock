# CarbonClock — What Changed (final version, 28 Nov 2026)

*Read this first: **Section AB** is the independent QA round (25 issues found by a dedicated attack on every feature, 24 fixed with a test each, 1 stated limitation; two new test suites; production kept separate from your laptop); **Section AA** is the final audit round (distinct colour per section, nothing over the clock, SRS acceptance audit 51/51, full regression, deployment green light; step-by-step guide in the shared doc "CarbonClock — Deployment Guide" and `DEPLOY.md`); **Section Z** is the UI/UX round (top-bar fixes, fuller page layouts, look E with the CarbonClock dial, India-specific icons, motion and habit features; before/after in `docs/CarbonClock_UI_Before_After.pdf`); **Section Y** is the walkthrough round (routing like other apps, chart and admin fixes, `docs/CarbonClock_Walkthrough.pdf`); **Section X** aligns the app with the team's design board (Ask for help, deadline prompt, reliability, meeting rooms, API templates); **Section W** is the production-readiness round (independent review, anti-cheat, crash-proofing, one-tap logging); **Section V** is the project-manager check before it; **Section U** is the launch-readiness round. A plain-language overview for the panel is in `docs/CarbonClock_Project_Handbook.pdf`. **Section T** (regional food, charts, Time Bank hardening, admin), **S** and **R** are the rounds before. Deploy guide: `DEPLOY.md`. Test scripts: `e2e/`.*

---

## AB. Independent QA round (29 Nov, afternoon): 25 findings, 24 fixed, 1 limitation stated

A separate QA pass attacked every part of the product as a cheater, a clumsy user and an attacker would: time banking (hours, escrow, cancels, disputes, QR scans), carbon tracking (GPS traces, tickets, shared rides), gamification (points, challenges, streaks, leaderboards), sign-up and sign-in, the contact form, the engine API and the browser itself. It reported **25 issues: 4 high, 7 medium, 14 low**, each confirmed on the running stack with a script. Every fix below was re-checked by re-running that same script.

### What was found and how it was fixed

| # | Severity | Problem found | Fix |
|---|---|---|---|
| 1 | High | A time-bank receiver could type a 300 km ride with 6 people (or a distance on an online session) and get a large "verified" carbon saving | Distance is accepted only for trip categories (ride share, shared errand); riders are always 2 in the time bank; the distance is the GPS trace, otherwise capped by the measured session time × 40 km/h. The QA's 300 km claim now records 16.7 km; remote help records the normal 8 km avoided trip |
| 2 | High | Confirming with fewer than 0.25 hours could move credits and then fail, freezing another exchange's escrow (on databases without transactions) | Hours must be ≥ 0.25 (rounded to quarter hours); the exchange is validated before any credit moves; escrow is marked settled immediately and a settled exchange is never paid twice; the linked carbon record is reused on retry |
| 3 | High | Shared rides outside the time bank: two accounts on one phone, 6 claimed seats → farmed points | Savings split by the people who actually scanned in (driver + riders); accounts that share a phone get an unverified record; a typed distance over 30 km needs GPS to be verified; seats must be 2–6 |
| 4 | High | A receiver could cancel after the work was done and get a full refund | Once the session has started (or the provider has confirmed delivery), the receiver can't cancel; the app says "raise a dispute instead" |
| 5 | Medium | A receiver could cut the paid hours on their own | Lowering the hours without measured evidence needs the provider to confirm again; if they don't, the exchange goes to a dispute after the time-out instead of completing |
| 6 | Medium | Someone could re-register an unverified email with their own password and take the account when the owner clicked the link | Re-registering never replaces the password. If a different password was used, clicking the link makes the owner choose a new password (old sessions are ended) instead of signing anyone in. An already-verified email gets an "already registered" email, and the screen looks the same as a new sign-up |
| 7 | Medium | A made-up GPS trace or typed ticket fields are accepted | **Not fixable on the server** (the phone is the only witness). Kept as a stated limitation: daily caps (200 verified points, km limits per mode) bound it, and these records carry less weight than QR or co-rider evidence |
| 8 | Medium | Weekly challenge points were kept after undoing the entries | A challenge that is no longer complete takes its points back; "save 5 kg" counts evidence-weighted savings |
| 9 | Medium | Leaderboards rewarded not logging | Boards rank per logged day and need 7 logged days (improvement: 5 baseline days); others show "needs N more days" |
| 10 | Medium | A provider could freeze the receiver's credits by disputing before the session | A provider can't dispute before the session starts; the receiver can cancel and the credits return |
| 11 | Medium | Parallel duplicate submissions (FerretDB only) | Carbon logging, ticket fingerprints, requests, help posts, QR scans and every points change are serialised per user / per item |
| 12 | Low | Login limit could be dodged by changing the forwarded IP | Extra limit keyed on the account email alone (30 per 15 min) |
| 13 | Low | Back-dated entries built an instant 7-day streak | Streaks and consistency count the day an entry was made, not the day claimed |
| 14 | Low | Undoing a 0-point entry cost 5 points | No award → nothing taken back; never taken back twice |
| 15 | Low | The new-partner bonus was never paid | The check excludes the exchange being completed |
| 16 | Low | Sign-up revealed which emails have accounts | Same response either way (see 6) |
| 17 | Low | A help post stayed "taken" after the owner cancelled | Owner cancel closes it; helper drop-out reopens it before the deadline, otherwise it expires |
| 18 | Low | Exchange partners' emails were sent to the browser | Only first and last name |
| 19 | Low | No length limits on listing text and names | Title 100, description 600, circle name 60, names 50, contact fields 100/150/5000, comments and reasons 300–500 |
| 20 | Low | The scan-anywhere QR route wasn't locked | Locked per exchange |
| 21 | Low | A phone claiming huge GPS accuracy widened the co-location check | Claimed accuracy is capped at 80 m |
| 22 | Low | In-app feedback limit was per network | Per signed-in user |
| 23 | Low | Invisible or right-to-left trick names were accepted | Names are normalised; invisible and direction-control characters and `<>{}$` are removed; a name must contain a letter |
| 24 | Low | "Leave" on a circle you aren't in said "You have left" | Returns 400 |
| 25 | Low | Contact form: no email check; text went unescaped into the notification email | Email and field types checked; every user-supplied value is HTML-escaped in all emails |

**Browser-side problems found by the new UI suite and fixed:** a damaged saved login (bad JSON in storage) could blank the app → now signs out cleanly; blocked browser storage threw errors → safe wrappers; going offline showed a generic retry → "You're offline - nothing was saved"; Marketplace now hides Dispute / Cancel when they no longer apply and shows a brass note when the receiver lowered the hours; leaderboard labels say "per logged day".

### Every interface also checked by the QA team and found sound
QR proof (no scans before accept, codes can't cross exchanges or phases, no self-scan, five simultaneous confirms paid once); input validation (NaN, Infinity, hex, arrays, 1e7, bad dates); NoSQL injection; mass assignment; other people's data (IDOR) on every route; admin routes 403 for normal users; engine secret; CORS; stored script text shown as plain text; avatar files served safely; reset links single-use; 25 parallel AI calls don't slow another user.

### New test suites
- `Backend/tests/integration/qa-round.test.js` (13 tests) and `abuse.test.js` (4): one test per finding, so it can't come back.
- `Frontend/src/__tests__/qaRound.test.jsx` (4): damaged saved login, blocked storage.
- `e2e/abuse.cjs` (87 checks against the live stack, plus run-wide invariants: credits conserved, no negative balance, no server errors).
- `e2e/uiabuse.cjs` (12 checks in Chromium: double clicks, Back after sign-out, offline, 50-character names, unknown pages, script-like text).
- `regress.sh` now also runs the SRS audit, both abuse suites and a 30-user spike.

### Results on the final code (29 Nov)
| Suite | Result |
|---|---|
| Backend unit · frontend · AI engine | **90 / 90 · 84 / 84 · 175 passed** (667 sub-cases) |
| Integration (API + database) | **107 passed, 0 failed**; 4 need genuine MongoDB and run in GitHub CI |
| SRS acceptance audit | **51 / 51** |
| Abuse suite (new) · clumsy-user browser suite (new) | **89 / 89 · 12 / 12** |
| System · Time Bank fraud and fairness · first-time user | 15 / 15 · 27 / 27 · 18 / 18 |
| AI resilience · AI dynamic · security · user acceptance | 12 / 12 · 7 / 7 · 32 / 32 · 17 / 17 |
| Fuzz · UI sweep · one-tap logging · help flow | 2 / 2 · 12 / 12 · 14 / 14 · 12 / 12 |
| Screen audit · layout scan (2 users × 12 screens × 6 widths) · sticky-scroll scan | 0 issues · 0 issues · 21 / 21 |
| Page load on throttled 4G | 7 / 7 |
| Load (10 users × 20 rounds) · spike (30 users × 10 rounds) | 0 errors, 400 / 400 and 600 / 600 AI answers from the live engine |
| Contrast (WCAG AA) | 2 flags, both the decorative gradient heading the checker can't measure (unchanged) |
| Performance budgets | 10 / 13, the same three as in rounds AA and Z: dashboard, circle chart and logging take 1.6–2.1 s (p95) when 20 requests from **one account** arrive at once on the laptop stand-in database; each takes 0.11–0.16 s alone; 0 errors. Logging is ~0.35 s slower at that load than before because one person's entries are now saved one at a time (fix #11) |

The first full run of the abuse suite showed 86 / 87: its credit total counted only spendable credits, and one step left 10 credits reserved because the receiver's cancel after the session start is now (correctly) refused. The suite now counts spendable + reserved credits, cancels that step as the provider, and checks that nothing stays reserved; credits are conserved exactly (180 → 180).

### Production safety
The laptop and the live site share nothing but code: separate Atlas projects (`CarbonClock-Dev` / `CarbonClock-Prod`), separate users and passwords, separate secrets, and code reaches production only through a green CI run. The demo seeder refuses any database whose name doesn't say dev/test/demo/staging/qa, and integration tests refuse any test database whose name lacks "test", so neither can be pointed at production by mistake.

---

## AA. Final audit round (29 Nov): section identity, crowding, SRS audit, green light

**1. Each section has its own colour (it didn't before).** The review found two real mistakes from round Z: Circles (#72c3d6) and AI Insights (#5fd3b0) were both teal, and Time Bank (#e2b25c) and Leaderboard (#f0c75e) both gold; and an old rule in `styles.css` (`.section-label span { color:#fbbf24 }`) painted every section heading amber. Now:

| Section | Accent | Unchanged |
|---|---|---|
| Dashboard, Calculator | green #a8dc5c | base, grain, clock, typography on every page |
| Time Bank | brass #e2b25c | credits are brass everywhere |
| Circles | sky blue #7cb6ee | "CO₂ saved" stays green everywhere |
| AI Insights | violet #b49cf4 | |
| Leaderboard | coral #f2917b | |
| Profile / Admin | sage #c9d6a3 / slate #b9c4d6 | |

The accent now also reaches section headings (bug fixed), rings (Circles, AI, Leaderboard), links, card hover edges, focus rings, stat icons and a short clock-tick bar under each page title; the section glow is a little stronger (0.14 → 0.20) and the clock face/hand a little clearer. Dashboard shortcuts and stat tiles use the colour of the feature they open (AI tips violet, points coral). Generator: `ui_tools/generate_cc_look.cjs`.

**2. Nothing overlaps or touches.** A new scan (`ui_tools/overlap_scan.cjs`) checks 12 screens × 6 widths (390–1920 px) × 2 users for overlapping boxes, boxes with < 8 px between them, clipped text, sideways scroll and buttons drawn over the clock. Found and fixed: page buttons (Create a circle, Refresh, Manage circles, Offer a service) sat on the clock face → they now sit in a row under the page description; Circles side panel touching the join strip; AI summary band touching the tips; Calculator form touching "How this is measured"; dashboard stats strip close to the shortcuts; the clock hand showing through the semi-transparent goal card (now solid); on tablets the clock fades earlier. A second scan (`ui_tools/sticky_scroll_scan.cjs`) scrolls every page at 3 laptop sizes and checks that no sticky box covers another: it caught the Calculator's sticky "Live estimate" sliding over "Today so far" (Today so far now sits above it) and the dashboard clock hand standing behind the goal card (the dial moved right of it). Result: **0 issues** in both scans.

**3. A wrong number caught by the audit.** The dashboard's "X km not driven in a petrol car" divided by 140 g/km, which is the *speed limit* for a car in the GPS check, not its emission factor. The server's factor (DEFRA 2024) is 170 g/km → the dashboard now uses 170; unit test updated (42.39 kg = 249 km).

**4. Deployment risks removed.** `render.yaml` pins `NODE_VERSION=22` (Render resolves an open range like `>=20` to the newest Node release); `engines` is now `>=20 <25`; CI runs on Node 22; a root `.node-version`; `.venv/`, `venv/`, `.vscode/` added to `.gitignore`. Muted text lightened #a3ac95 → #aeb6a1 after the stronger glow pushed it to 4.47:1 in the contrast suite (now ≥ 5.1:1; suite back to the 2 known flags).

**5. SRS acceptance audit — 51 / 51** (`e2e/srs_audit.cjs`): every objective and methodology bullet of the CPG-266 proposal checked live: registration with email verification and region; circles; 7 service categories; 1 h = 10 credits; escrow on accept; no credits before confirmation; two-phone QR; history, statement and rating; no double confirm; transport/electricity/food/LPG with standard factors (170 g/km, CEA 675 g/kWh, 42.39 kg per cylinder) and factor version on every record; daily/weekly/monthly/cumulative series; circle comparison; undo; public vs private and savings; distance scaling; separate two-wheeler/auto/e-rickshaw; GPS verified and implausible GPS flagged; old traces and 5,000 km rejected; shared-ride QR verified near, unverified far; raw GPS not stored; credit balances private; EVs from the grid; points, 5 badge tiers, rewards for both exchange and low-carbon logging; circle-only leaderboards; weekly challenges, streak and weekly goal; LinUCB tips and feedback; feedback to admins; admin analytics/audit/risk and 403 for users; dashboard p95 104 ms single-user.

**6. Full regression on the final code (29 Nov):** backend unit **89/89** · integration **91 pass, 0 fail, 3 skipped** (need genuine MongoDB; they run in GitHub CI) · frontend **80/80** · engine **175 passed** (667 sub-cases) · system 15/15 · Time Bank 27/27 · first-time 18/18 · AI 12/12 · AI dynamic 7/7 · security 32/32 · UAT 17/17 · beta/fuzz 2/2 · UI sweep 12/12 · PM audit 0 issues · one-tap 14/14 · help flow 12/12 · page load 7/7 · load 0 errors, 400/400 AI live · contrast 2 (known gradient heading) · performance 10/13 in the full run (same stand-in database artefact as before, 0 errors) · overlap scan 0 · full walkthrough **64 screens, 0 failed steps** (`docs/CarbonClock_Walkthrough.pdf`; the script now dates backfilled entries at noon IST so the streak is the same at any hour).

**Green light: yes, deploy**, on four conditions: fresh secrets (never the development `ENGINE_SHARED_SECRET`); three green CI ticks on GitHub before the first deploy; the Phase G live checklist on two real phones over https; a verified Resend domain if people other than you must receive email (or one of the fallbacks).

---

## Z. UI/UX round: fixes, fuller pages, look E, icons, motion

Five points, done in order and checked on screen after each one. The extra styling lives in five new stylesheets loaded after the existing ones (`cc-fixes.css`, `cc-layout.css`, `cc-look.css`, `cc-icons.css`, `cc-motion.css`), so each point can be reviewed or switched off on its own. The landing page only got the small header fix.

**Point 1. Fixes for things that were visibly broken**
| Problem | Cause | Fix |
|---|---|---|
| Credits, avatar and sign-out hung off the end of the top bar (Dashboard, Profile, Security; and every page on 1024 px laptops) | Those pages used a 1080 px column, narrower than the bar's content | One 1240 px column on every page; on 1024–1180 px the word "credits" is dropped and spacing tightens. Measured: 0 overflows across 7 pages × 6 widths |
| Empty dark gap after the logo; active-tab dot drawn over the letters; sign-out icon a few px high | A general `nav` rule also styled the pill bar; dot indicator; icon not centred | Rule scoped out; active tab is now a filled tab; icon centred |
| "Request this" box opened 200 px above the screen ("cut off") | The page entrance animation left a transform on `<main>`, so pop-ups positioned relative to the page | The animation releases the transform when it ends; every pop-up opens centred |
| Toasts covered the credits pill / avatar; on phones the top bar | Fixed offset of 12 px | Toasts sit under the bar |
| "Logged ✓" overlay on the calculator showed the old text through it | Translucent backdrop | Opaque card colour behind the glow |
| Feedback button covered the Time Bank side panel and phone form fields | Large fixed pill | Laptop: compact round button that grows on hover. Phone: moved into the More menu (new "Feedback" item) |
| Bottom menu hid the last form field on phones | Too little bottom padding | Padding covers the menu |
| Dashboard summary strip: labels ran into the wave | Wave filled the whole strip | Wave limited to the lower part |
| Credit statement showed "Paid · 0" | A payment comes out of reserved credits, so the spendable change is 0 | Shows "−10 from reserved" (and any amount returned) |
| Titles forced into Title Case ("Help Setting Up Excel For My Project") | `text-transform: capitalize` | Only the first letter is raised |
| "4 more to unlock" cut off on circle cards; a hidden friend in the chart legend looked broken | Single-line footer; faded chip | Footer wraps; hidden friends show a hollow dot and dashed outline |
| Sign-up / sign-in: logo shown three times; "Sign in" link in browser blue; "Show" sat on the password placeholder | — | One brand mark; green links; padding for the Show button |
| Landing (subtle): "Sign in" wrapped onto its own row; "Start Tracking" underlined; phone "Sign in →" arrow overlapped the text | Four items in a wrapping row | Actions grouped on the right; underline removed; arrow given room |
| Dashboard "What do you want to do today?" stuck to the top of the screen while scrolling, over content and pop-ups | It is a `<nav>`, so the general sticky nav rule applied | Made static |

**Point 2. Pages that were empty on one side**
- **Profile:** two columns. The left has an identity card (photo, level chip, "member since", level ladder with points to the next level, credits / CO₂ saved / exchanges / reliability, recent activity). The right has region & language, security and quick links.
- **Circles:** card grid plus a side panel with the active circle's members, an unlock ring ("3 more members to unlock leaderboards"), an invite button and "How circles work".
- **Calculator:** under the live estimate there is now "Today so far" (bar split by category, legend) and the 3 latest entries. The estimate still follows you down the form.
- **Post a service:** live preview of the listing card as friends will see it, with tips.
- **AI Insights:** summary band (data-confidence ring, "~X kg CO₂e a month if you follow these tips", personalization, active days, tips accepted) and a 2-column grid.
- **Dashboard:** same width as every other page.

**Point 3. Look E: one clock, with each section having its own identity**
- The base is a brighter charcoal-green (#1e261b → #2c3323, between the landing's black hero and its olive sections) with fine grain.
- **One CarbonClock dial on every page** (`SectionClock.jsx`):
  - The same bezel ticks and leaf-tipped hand everywhere.
  - Each section has its own face: contours for Calculator/Profile, ripples for Time Bank, a ring of people for Circles, a constellation for AI, rays for Leaderboard, a grid for Admin.
  - The hand points to the section's hour and **sweeps clockwise** from the previous page's hour when you navigate.
- Section headings use clock tick-marks.
- **One accent per section, used in only five places** (active tab, page badge, clock hand/face, section headings, main button/selected tab): leaf green for Calculator, brass for Time Bank, lagoon for Circles, jade for AI, gold for Leaderboard, sage for Profile. Credits are always brass (green = carbon, brass = time).
- The Dashboard shortcuts and stat cards are colour-coded by the feature they belong to.
- The section is set on `.cc-root[data-sec]` by the shell from the route, so pages needed no changes.

**Point 4. Icons**
- Two-tone tiles: tinted in the section colour, with a faint fill inside closed shapes. Time-related icons are always brass.
- **Six India-specific icons** (`IndiaIcons.jsx`, same grid and stroke as lucide):
  - **auto-rickshaw** and **e-rickshaw**: previously both used a taxi icon;
  - **LPG cylinder**: previously a petrol pump;
  - **metro**, **thali** (food) and **pressure cooker** (cooking gas): new.
- Small motion:
  - the leaf grows on "Logged";
  - the hourglass turns over on Time Bank actions;
  - the phone scan button breathes;
  - the QR frame pulses while waiting to be scanned;
  - sparkle, leaf and arrow nudge on hover.

**Point 5. Motion and engagement**
- **Dashboard welcome band:**
  - greeting by India time;
  - level chip, **logging streak**, "N logged today";
  - "Today: X kg · an average Indian ≈ 5.5 kg a day";
  - a rotating everyday comparison of CO₂ saved (km not driven in a petrol car at the engine's 140 g/km, days of an average Indian's footprint, LPG cylinders' worth);
  - a **weekly goal ring** for low-carbon trips (5 a week; bus, metro, walk/cycle, shared or electric).
- **Server addition:** `getSummary` returns `engagement` (`engagementFrom` in `dashboardAggregator.js`). The streak counts days when entries were actually made (IST), never the spread-out bill shares, so one monthly bill can't fake a 31-day streak. Covered by 5 new unit tests.
- **Milestone celebrations** (new level, first exchange, 7/30/100-day streak):
  - shown once per device with light confetti;
  - the first visit only records a baseline;
  - a level going down is never celebrated.
- **Motion:**
  - tab highlights slide between tabs (every tab row and segmented control);
  - cards below the fold rise in as you scroll;
  - rings and bars draw in;
  - the credits pill ticks with a floating "+10";
  - buttons respond to presses.
- **Reduce motion:** with "reduce motion" on, everything appears in its final state; the scroll effect is also skipped under test automation, so full-page screenshots are complete.

**Also fixed after reviewing the new walkthrough:** the quick-link icon tiles on Profile stretched into bars (a flex rule matched the tile too). A celebration that opened during the page's entrance animation was positioned relative to the page and scrolled it down; it now waits for the page to settle, renders at the app root and focuses its button without scrolling. And a walkthrough-script bug: the "CO₂ saved" chart screen had always shown the Emissions tab, because the tab's name has a subscript 2.

**Tests after this round (all on the final code):**
- Backend unit 89/89 (5 new: streak and weekly goal). Integration 91 pass, 0 fail, 3 need real MongoDB. Frontend 80/80 (10 new: statement amounts, level ladder, celebrations, greeting, comparisons, section clock). Engine 175 passed (667 sub-cases).
- End to end: system 15/15, Time Bank 27/27, first-time 18/18, AI 12/12, AI dynamic 7/7, security 32/32, UAT 17/17, beta 2/2, UI sweep 12/12, PM audit 0 issues, one-tap logging 14/14, Ask-for-help 12/12, page load 7/7, load test 0 errors (400/400 AI live).
- Contrast: 2 flags, the same decorative gradient heading as before. The sliding tab highlight first raised 14 false flags; the selected tab now keeps its own solid colour, which fills in as the highlight arrives.
- Performance 10/13 inside the full run, identical to the previous round (a test-database artefact; 13/13 standalone). The dashboard summary is no slower with the new streak data (1133 ms vs 1132 ms median at 20 concurrent).
- Walkthrough: 64 screens (one new: the streak celebration), 0 failed steps.

**Deliverables:** `docs/CarbonClock_UI_Before_After.pdf` (each changed screen before and after); `docs/CarbonClock_Walkthrough.pdf` re-shot on the new UI; `docs/CarbonClock_Panel_Defence_Book.pdf` with round Z, updated results and section 17 (design language + UI questions); `ui_tools/generate_cc_look.cjs` (regenerates `cc-look.css`).

**A real race found during the test run (fixed):** creating or joining a circle saved the whole user record. If a points award had just updated the user's badges, that save failed its version check: a VersionError on MongoDB, or a silent no-op on the test database, so the new circle wasn't made active. Circle membership is now written with targeted updates (`joinUserToCircle` in `gamification.controller.js`). This applies to create, join, switch and leave.

---

## Y. Walkthrough round: routing, and what the screenshots revealed

**Routing now matches common practice (Gmail, Notion, Slack, Strava):**
| Situation | Before | Now |
|---|---|---|
| Signed-in user types the address / opens a bookmark | Landing page again | Straight to the dashboard (`routes/HomeRoute.jsx`); the landing stays at `/home` ("Main site") |
| Signed-in user opens `/login`, `/SignUp`, `/forgot-password` | Saw the form again | Taken into the app (`routes/GuestRoute.jsx`) |
| Signed-out user opens a deep link such as `/marketplace?tab=help` | Returned to the page after sign-in, but lost `?tab=…` | Returns to the exact page including the tab |
| New visitor, installed PWA, sign-out | — | Unchanged: landing page; PWA opens on the dashboard; sign-out goes to Sign in and wipes personal data |

**Found by reviewing every screenshot (all fixed and tested):**
1. A scanned monthly electricity bill was charted entirely on the day it was scanned (one giant bar, "+3992 %", and an inflated "Logged today"). It is now spread evenly over its billing period in the daily / weekly / monthly charts, the circle comparison and the "Logged today" meter; all-time totals are unchanged (`spreadOverPeriod` in `dashboardAggregator.js`; new integration test).
2. The "Join online session" link used the browser's default dark blue on dark green (unreadable). Links in notes and hints now use the light accent colour.
3. Admin "CO₂e avoided" showed 0 kg on the local test database (a FerretDB `$sum` bug for that pipeline). The figure is now summed in JS over the rows that carry a saving, the same portable approach the dashboard uses; correct on MongoDB and any compatible store.
4. Script-side: the walkthrough's QR code is read live from the provider's screen; Ravi's device shares location, so the exchange shows "QR + location verified".

**Deliverables:** `docs/CarbonClock_Walkthrough.pdf` (36 pages, 63 screens of a brand-new user, Priya, from typing the address to every tab, with real inputs, a two-device Time Bank exchange, Ask for help, admin and phone) and `CarbonClock_Walkthrough_Screens.zip` (full-resolution screenshots).

**Tests after these changes:** backend unit 84/84 · integration 91 pass, 0 fail, 3 need real MongoDB · frontend 70/70 (5 new routing tests) · first-time 18/18 · system 15/15 · help flow 12/12 · UI sweep 12/12 · PM audit 0 issues. The system suite failed once on the suspension check (14/15) and passed in two exact re-runs; the check now prints its status codes in case it recurs.

---

## X. Design-board alignment (team's Excalidraw board)

Every point on the board was mapped to the code. Where the board was better we built it; where our design was already stronger we kept ours (reasons in the Panel Defence Book, section 6). All new pieces reuse the existing escrow / QR / GPS / anti-fraud engine.

| Board point | Decision | What was done |
|---|---|---|
| Post a request + deadline, friends accept, first one gets it | **Built** | `Ask for help` tab (`HelpWanted.jsx`, `helpRequestService.js`, `HelpRequest` model, `/help-requests` API). Atomic first-to-accept + per-post lock; becomes a normal exchange (escrow, QR, measured billing). Max 3 open posts; deadline 30 min–30 days; expires untaken. |
| No one accepts → friends of friends | **Built, with trust gate** | Opt-in per post; helper needs 1 verified exchange; exchange is QR-only (`requireProof`). |
| Helper cancels midway → cancel with reason | **Built** | Cancel dialog with quick reasons; reason shown to the other person; optional in the API so nothing breaks. Drop-outs counted (`User.dropouts`); post reopens. |
| Reputation updated | **Built** | Reliability = delivered / (delivered + dropped), shown after 3+ (`utils/reputation.js`); on listings and help posts. |
| Deadline → "Is the work completed?" → extend | **Built** | Overdue prompt in My exchanges: It's done / Give more time (+1 / +3 days, max 3, ≤ 14 days) / Not done – cancel. `PATCH /transactions/:id/extend`. |
| Temporary ban (1 week) | **Built** | Admin suspension for 1–90 days, ends by itself; or until lifted. |
| Online work → meeting link generated by our system | **Built** | Private Jitsi room on accept for online categories (`integrations/meeting.js`, no key; `MEETING_BASE_URL` optional). Proof is still the rotating codes. |
| Dashboard "What do you want to do today?" | **Built** | Four quick actions on the dashboard. |
| LLM decides fraud | **Kept ours** | Evidence + admin decide; LLM *summary for admins* as a switched-off template. |
| Deduct credits as penalty | **Kept ours** | Escrow returns credits; no negative balances; reliability/suspension carry the cost. |
| Distance API + fallback API | **Kept ours + template** | GPS / typed / straight-line, no key needed; Google → Mapbox → OSRM template. |
| Cab QR at pickup and drop; ticket mid-journey | **Kept ours** | Driver QR + GPS; ticket OCR, once per ticket, mode check; GPS + ticket strongest. |
| Rough emission factors | **Kept ours** | Sourced, versioned factors (DEFRA, IPCC, CEA v22, per-dish recipes). |
| Landing social proof "5,000+ members" | **Kept ours** | No invented numbers. Fixed: dead "View Demo" button; "4 domains" → 5. |

**APIs:** nothing was connected with real keys. `API_INTEGRATIONS.md` (project root) lists what is required (Atlas, Resend, hosting) and the optional templates in `Backend/src/integrations/` (LLM dispute summary, road distance, Google Meet, avatar storage), plus new `.env.example` entries.

**Tests (round X):**
| Suite | Result |
|---|---|
| Backend unit | 84 / 84 |
| Backend integration (incl. new `helpRequests.test.js`, 9 tests) | 90 pass, 0 fail, 3 need real MongoDB |
| Frontend (incl. new `HelpWanted.test.jsx`) | 65 / 65, build OK |
| Engine | 175 passed (667 sub-cases) |
| New browser test `e2e/help.cjs` (2 people, phone + laptop) | 12 / 12 |
| System · Time Bank 3 users · first-time · AI · AI dynamic · one-tap logging | 15/15 · 27/27 · 18/18 · 12/12 · 7/7 · 14/14 |
| Security · UAT · beta · UI sweep · PM audit (now 17 screens incl. Ask for help) | 32/32 · 17/17 · 2/2 · 12/12 · 0 issues |
| Contrast | 0 real failures (gradient heading false positive) |
| Page load · load (10 users × 20 rounds) | 7/7 · 0 errors, 400/400 AI live |
| Performance | 13 / 13 on a fresh test database. 10 / 13 at 20 concurrent users once the test collection has ~850 rows: FerretDB's plan is `SCAN carbonactivities` with no filter pushdown (it ignores our `{user, occurredAt}` index), so one user's 40 rows take ~85 ms. Atlas uses the index. Re-run `e2e/perf.cjs` after deploying. |

Total: **602 automated test cases** + 667 engine sub-cases.

---

## W. Production-readiness round (architect + project manager)

**How issues were found.** A separate reviewer who had not written the code read the whole backend and engine with one brief: find what crashes the server or lets a user cheat (file, line, scenario). Each finding was confirmed in the code, reproduced as a failing test, fixed, and re-tested. A frontend audit (crash paths, offline, shared phones) and a visual pass on phone and laptop covered the client.

### W1. Cheating paths closed (each has a test in `tests/integration/robustness.test.js`)
| # | Cheat | Fix |
|---|---|---|
| C1 | `user` in the body of `/carbon/rides` (and `/join`) replaced the signed-in user, so one account could farm verified 999 km rides | Named fields only; owner always from the session; rides ≤ 300 km |
| C2 | Time Bank ride share with `distanceKm: 1000000` | Strict number, 0–300 km, 2–6 people; clamp in the carbon link |
| C3 | Typed shared ride with `qrVerified: true` and a billion riders became "verified" | Allow-list of client fields; participants 2–6; server-only flags dropped |
| H1 | Daily caps skipped whenever evidence was attached (fake GPS arrays, random ticket numbers) | Caps apply to every self-logged entry; GPS must end within 24 h, last ≤ 12 h, ≤ 5,000 points |
| H2 | +5 points per entry without limit; badges kept after undo | 10 logging awards a day; verified savings ≤ 200/day; new electricity/items/PNG caps; 60 logs/hour; badges follow the balance |
| H3 | Flagged exchanges still earned carbon points | `noPoints` on the linked carbon event |
| H4 | Receiver could cut pay below a QR-measured session | Never below measured time; hours and rating validated before settlement |
| H5 | Stolen token valid for 7 days, even after a password reset | Token version; reset and new **Sign out of all devices** end every session |
| M3 | Registering a victim's email first with your own password | Re-registering an unverified email replaces the pending sign-up |
| M5 | Omitting the install id skipped the two-phone check | Flagged, no points (app always sends one; in-memory fallback in private mode) |
| M6 | Dispute after proven delivery, then a 14-day auto-refund | Disputes only while live; after proof → admin only |
| M7 | Parallel logs slipped under the daily points cap | Awards serialised per user |
| M11 | Repeated "helpful" clicks moved the shared AI model | One reaction per person per tip per day + rate limit |

### W2. Crash-proofing, latency, security
- **Process:** handlers registered before start-up; an uncaught exception drains requests, closes the DB and exits for a clean restart; rejections are logged and contained; SIGTERM closes the scheduler, server and DB.
- **Timeouts:** request 30 s, headers 20 s, keep-alive 65 s (Node); engine socket 15 s and 2 MB body cap.
- **Database:** connect retries with back-off; reconnect logging; quick 503 + `Retry-After` while reconnecting; driver errors mapped to a friendly 503.
- **Engine:** emission factors cached across requests (1 h) and failed lookups not retried for 60 s, so each request holds the engine for milliseconds; `/health` no longer reveals internal URLs.
- **API:** engine-state secret checked before the 9 MB body is parsed; rate limits on verify/reset links, logging, rides and AI feedback; indexes on token hashes; query strings sanitised; avatar uploads checked by magic bytes with forced extension and CSP; non-string inputs give 400, not 500; region validated; constant-time login for unknown emails; circle members no longer see each other's credit balance; circle creation serialised and description capped.
- **Admin analytics:** feedback count now uses a portable count (was 0 on some databases).

### W3. Frontend resilience and privacy
- Offline or a sleeping server at app start **no longer signs you out** (only 401/403 does).
- Sign-out (and expiry) wipes everything personal from the phone: AI tips, unsent GPS trips, profile. Install id and language stay.
- After a new deploy, an open app **reloads itself once** instead of showing a broken screen (`utils/lazyRetry.js`, `vite:preloadError`); the error screen resets when you move to another page.
- API requests time out after 30 s; GETs and logging (now retry-safe) retry with back-off; the food/transport catalogue reloads by itself when the server wakes.
- Email link opened twice: "already verified, please sign in" instead of "invalid link".
- **Retry-safe logging:** each tap carries a one-time `clientRef`; a retry returns the saved entry, never a duplicate (unique index on MongoDB).

### W4. More automation: "Your usuals"
One-tap chips for what you log most (from the history already loaded, no extra request). Same endpoint and checks as manual entry, Undo in the toast, swipeable row on phones. Bills, tickets, GPS, QR and Time Bank entries are never offered (their proof can't be repeated). History rows now show readable names.

### W5. UI polish
"Matched" badge no longer covers long titles; usuals row on phones; PNG input capped at 150 SCM to match the server.

### W6. Tests (all on the final code)
| Suite | Result |
|---|---|
| Unit · backend | 84 / 84 |
| Unit · frontend | 62 / 62 · build OK |
| Unit · engine | 175 passed (667 sub-cases) |
| Integration · API + DB | 81 pass · 0 fail · 3 need real MongoDB |
| System | 15 / 15 |
| Time Bank, 3 users | 27 / 27 |
| First-time user | 18 / 18 |
| AI resilience | 12 / 12 |
| AI dynamic (browser) | 7 / 7 |
| One-tap logging | 14 / 14 |
| User acceptance | 17 / 17 |
| Beta / fuzz | 2 / 2 · no crash, no injected script ran |
| UI sweep | 12 / 12 |
| PM audit | 0 issues |
| Security | 32 / 32 |
| Contrast (WCAG) | 0 real failures* |
| Performance | 13 / 13 |
| Page load (4G, slow CPU) | 7 / 7 · first paint 1.2 s |
| Load | 0 errors · 400/400 AI live |

\* the gradient "Greener Future" heading (checker can't measure gradient text). Total **578 automated cases** + 667 engine sub-cases. The `e2e` scripts `ai.cjs` (region code) and `perf.cjs` (writes spread over two accounts, because one account may now log at most 60 entries an hour) were updated to the new rules.

### W-files changed
Backend: `controllers/carbon.controller.js` (allow-list, GPS time check, clientRef, ride fields), `controllers/auth.controller.js` (input types, re-registration, token versions, logout-all, timing), `controllers/transaction.controller.js` (ride limits), `controllers/gamification.controller.js` (no credits, locked create), `controllers/admin.controller.js` (flag labels), `services/carbonTracking/carbonCalculationEngine.js` (caps for all entries, new caps, clientRef), `services/carbonTracking/rideSessionService.js`, `services/timeBanking/transactionService.js` (measured floor, validation, disputes, device flag, noPoints), `services/gamification/pointsService.js` (daily caps, lock, badges), `services/insights/recommendationBridge.js` (feedback dedupe), `services/integration/carbonLinkageRegistry.js` (clamp), `services/analytics/usageAnalytics.js`, `middleware/auth.js` (token version), `middleware/upload.js`, `middleware/sanitize.js`, `middleware/errorHandler.js`, `models/User.js`, `models/CarbonActivity.js`, `models/PointsLedger.js`, `models/Transaction.js`, `models/FriendGroup.js`, `config/db.js`, `routes/index.js`, `app.js`, `server.js`; tests `integration/robustness.test.js` (new), `flows.test.js`, `verification.test.js`. Engine: `engine_server.py`. Frontend: **`components/QuickLog.jsx`**, **`utils/lazyRetry.js`**, **`utils/session.js`** (new), `App.jsx`, `main.jsx`, `ErrorBoundary.jsx`, `AuroraLazy.jsx`, `context/AuthContext.jsx`, `api/axiosClient.js`, `api/index.js`, `utils/geo.js`, `VerifyEmail.jsx`, `Profile.jsx`, `CarbonCalculator.jsx`, `i18n/strings.js`, `cc-theme.css`; test `__tests__/robustness.test.jsx`. e2e: `quick.cjs`. Docs: `docs/CarbonClock_Panel_Defence_Book.pdf` (new).

---

## V. Final project-manager check (hand-over)

Every screen was opened on a phone (360 px), a tablet and a laptop, with API calls counted per screen, horizontal overflow measured and the console watched. Duplicated logic was also reviewed.

| Area | Finding | Fix |
|---|---|---|
| UI | Contact page scrolled sideways on phones (landing nav button too wide) | Mobile size rule in `StyledButton.jsx` |
| UI | Landing page 73 px wider than a phone screen (decorative shapes) | `overflow-x: clip` on html/body; sticky header unaffected |
| UI | Cooking-gas citation chip overflowed at 360 px | `chip--wrap` |
| Branding | "STB-DTC" and "global movement" on the landing page | "CarbonClock", "nationwide movement" |
| Hindi | Charts, appliance estimator and circle comparison stayed English | New `ch.*`, `cmp.*`, `est.*` strings |
| Frontend | Insights loading/retry written twice (Calculator + Insights) | One shared `hooks/useInsights.js`; exactly one call per log |
| Backend | Rule-based tips re-read activities already loaded, and could count undone entries | Preloaded rows passed in; `reversedBy: null` filter |
| Carbon | After undo, the same bill could not be scanned again | Undo retires the bill fingerprint; rollback restores it |
| Data | Demo accounts could show up in admin analytics | `User.isDemo` + exclusion in every analytics query; `npm run seed:demo -- --remove` |
| Performance | Repeated API calls? | None: 2–7 calls per screen on all 16 screens; catalogue loaded once |

**Guarantees.** Seed data never runs by itself and never touches real accounts; charts are recomputed from your own records on every request. AI tips refresh after every log/undo and on tab focus; if the engine is down, saved tips are shown and the app reconnects on its own (10 s ×3, then every 30 s); a page refresh re-calls the engine.

**Tests.** Backend unit 84/84 · integration 66 pass, 0 fail · frontend 56/56 + build · engine 175 passed · final e2e regression: system 15/15 · timebank 27/27 · first-time 18/18 · AI 12/12 · AI-dynamic 7/7 · security 32/32 · UAT 17/17 · beta 2/2 · device sweep 12/12 · PM audit 0 issues · page load 7/7 · load 0 errors (400/400 insights live). Contrast: 0 real issues (the 2 flags are the gradient "Greener Future" heading, which the checker can't measure). Performance 10/13: every single-user budget met; at 20 concurrent users the dashboard, comparison and log endpoints go over budget **on the SQLite-backed test database only** (a 280-row read alone costs ~100 ms there; on Atlas with the existing `{user, occurredAt}` index it is a few ms). Re-run `node e2e/perf.cjs` against the deployed API to confirm. New scripts: `e2e/aidyn.cjs`, `e2e/pmaudit.cjs`; new tests `tests/integration/demo-isolation.test.js`, `Charts.test.jsx`.

---

## U. Final launch-readiness round

### U1. Your chart question
The yellow dashed line in "Your carbon story" is the **12-month average**. It had no label, so the bar below it looked like a drawing error. **The numbers were right** (that bar was transport 2.38 + electricity 4.05 + food 1.89 = 8.32 kg). Fixed:
- the line is now labelled ("average 41.9 kg") and drawn above the bars;
- the chart opens on the range that actually has data (a new user sees 30 days, not 11 empty months);
- there's a proper baseline axis;
- the hover tooltip flips inward near the edges, so it never gets cut off (both charts);
- "no logs yet" fits on one line in the circle ranking.

### U2. Real bugs the launch tests found (all fixed, all now covered by tests)

| # | Bug | Impact | Fix |
|---|---|---|---|
| 1 | **5 simultaneous "confirm" taps paid the provider twice** | Credits created from nothing (150 → 160 in a 3-user circle) | Each exchange is changed one request at a time, **and** settlement first claims the exchange atomically in the database (`settlingAt`), which also holds across several API servers. Re-test: paid exactly once, credits conserved. |
| 2 | A provider who tapped "done" before the session could no longer start the QR session | The pair lost verified points | Showing the start QR withdraws the early "done" |
| 3 | Malformed JSON echoed the parser's internal message; any 500 echoed driver details | Information leak | Plain messages ("The request body is not valid JSON"); 500 details hidden in production |
| 4 | First page load shipped the landing-page and sign-in animation libraries (197 KB gzipped) | Slow on 4G | Landing, Contact and the WebGL sign-in background load on demand: **132 KB (−33%)** |
| 5 | 20 simultaneous suggestion requests from one user queued (2.2 s) | Slow AI on busy screens | One shared engine call per user: **0.18 s** (fixed earlier this round, re-verified) |

### U3. Time Bank with 3 users (Asha, Ravi, Meena) — fairness and fraud (`e2e/timebank.cjs`, 27/27)
- **Fairness:** all start with 50 credits; each sees the others' listings and never their own; the same 1 h of verified work earns the same 10 credits and the same points eligibility, whoever does it.
- **No points for collusion:**
  - mirror swaps (A→R then R→A) and rings (A→R→M→A) within 72 h;
  - one phone acting as both people (refused outright);
  - an identical GPS fix on two phones;
  - 2-minute sessions.
- **Theft attempts all refused:**
  - requesting your own listing; 50 h or negative hours;
  - the receiver accepting their own request; an outsider accepting;
  - confirming before the service; the provider confirming alone (pays nothing);
  - a start QR used as the end QR; a QR from another exchange; a made-up code;
  - 5 simultaneous confirms (paid once).
- **Conservation:** the circle's total credits are unchanged after 8 exchanges, and no balance goes negative. 5 flagged exchanges appear on the admin risk desk.

### U4. Launch checks
| Check | Result |
|---|---|
| Production boot with missing secrets / short JWT secret | **Refuses to start**, lists what's missing |
| Production boot with proper env | Health OK (`db: connected`), HSTS, CSP, nosniff, frame and referrer headers, no `x-powered-by`; unknown route 404; **graceful SIGTERM exit 0** |
| `npm audit --omit=dev` (backend, frontend) | **0 vulnerabilities**; engine needs only `numpy` |
| Secrets scan of the whole project | Clean (only placeholders in `.env.example` / `DEPLOY.md`); no `.env` packaged |
| PWA | `manifest.webmanifest`, `sw.js`, `offline.html`, icons, theme-color, description, viewport |
| Page load, Pixel 7 on throttled 4G + 4× slower CPU (`e2e/pageload.cjs`) | First paint **1.24 s**, sign-in form usable 1.9 s, sign-in → dashboard 1.7 s, calculator 1.5 s, 180-dish food tab renders in 0.2 s, Time Bank 0.9 s, layout shift 0.000 — **7/7** |

### U5. Added for demo day
`npm run seed:demo` creates three verified demo accounts (Punjab vegetarian metro user, Tamil Nadu two-wheeler user, West Bengal non-veg car user) in one circle, with ~10 weeks of history (765 activities) and 6 listings, so the charts and the circle comparison are full from the first click. It only touches those three accounts, is safe to re-run, and refuses to run on production without `--yes`.

### U6. Final test campaign (all on the final code)

| Level | Result |
|---|---|
| Unit: backend / frontend / engine | **83 / 56 / 175** (667 engine subtests), all pass |
| Integration (API + DB) | **63 pass, 0 fail**, 2 need real MongoDB (CI) |
| System (whole stack) | **15 / 15** |
| Time Bank fraud & fairness (3 users) | **27 / 27** |
| Performance (p95 budgets, 1 and 20 clients) | **13 / 13** |
| Page load on throttled 4G | **7 / 7** |
| Load (10 users × 20 rounds) | 400/400 AI calls **live** from the engine, 0 errors |
| Chaos (engine killed mid-load) | **240 / 240** answered (82 live, 158 cached) |
| First-time user journey | **18 / 18** |
| AI resilience | **12 / 12** |
| User acceptance (4 personas) | **17 / 17** |
| Beta / fuzz (344 hostile actions) | **2 / 2** |
| UI sweep (3 devices × 2 languages) | **12 / 12** |
| Security | **32 / 32** |
| Contrast | 0 real failures |
| Production boot, audit, secrets, PWA | all pass |

### U-files changed
Backend: `services/timeBanking/transactionService.js` (atomic settlement claim, early-done recovery), `controllers/transaction.controller.js` (per-exchange serialisation), `models/Transaction.js` (`settlingAt`), `middleware/errorHandler.js`, **`scripts/seedDemo.js`** (new) + `seed:demo` script, `.env.example`; tests in `timebank-integrity.test.js`, `sanitize.test.js`, `carbonCalculation.test.js`. Frontend: `TrendExplorer.jsx`, `CircleCompare.jsx` (labelled average, smart range, edge-safe tooltips), `App.jsx` (lazy landing/contact), **`AuroraLazy.jsx`** + 6 auth pages, `cc-theme.css`, `Charts.test.jsx`. Docs: `DEPLOY.md` (§8 new troubleshooting rows, §12 seed, §13 launch tests), `e2e/README.md`; new `e2e/timebank.cjs`, `e2e/pageload.cjs`.

---

## T. Previous round (regional food, charts, Time Bank hardening, admin), point by point

| # | You asked for | Done? | What I did / how it works |
|---|---|---|---|
| 1 | Spacing: header, tabs and panels felt cramped | ✅ | One spacing scale (4-px based) applied app-wide: 32 px under page titles, 24 px under tab rows, 30 px panel padding (22 px on phones), 24 px between form sections, 40 px between dashboard sections. Fixed a bug I had introduced that pushed the calculator's live-estimate card ~96 px down. The app background now runs to the bottom of long pages (there was a black band). |
| 2 | More interactive and enjoyable | ✅ | **Logging:** a success burst on the estimate card (check mark, kg logged, kg saved) plus a "Logged today" meter against the average Indian's ≈5.5 kg a day. **Food:** tappable quick-pick cards for your region and a "lower-carbon swap" card that applies the swap when tapped. **Servings:** a − / + stepper instead of typing. **Electricity:** appliance estimator (AC, cooler, fans × count, lights, fridge, geyser, TV, laptop, washing machine, iron, induction, pump) that fills in kWh. **Charts:** bars grow in, lines draw in, hover tooltips. **Everywhere:** pages fade in, buttons lift on hover and press in on tap, segmented controls, keyboard focus rings; animations switch off for users who ask for reduced motion. |
| 3 | Extensive, region-based Indian food | ✅ | **180 dishes** (was 46) across **North, South, East, West, North-East, Central and All-India**. Your cuisine is **picked from your state** (Tamil Nadu → South, West Bengal → East, Punjab → North, …) and any other region is one tap away. Search covers every region. Diet filter: Vegan · Veg · Egg · Non-veg · Jain. Groups: Meals & thalis, Breakfast & snacks, Street food, Sweets & desserts, Drinks, plus single items. Every dish is built from a raw-ingredient recipe; a test checks that each dish's diet label matches its ingredients (e.g. nothing with ghee or curd is marked vegan). New ingredient lines: coconut oil (palm-oil line), sabudana (cassava), fresh coconut. Swaps prefer the same cuisine and diet: Bengali mutton → macher jhol, not noodles. |
| 4 | More Indian options in other categories | ✅ | **Transport:** E-rickshaw / toto and Electric scooter, both calculated from **your state's grid** (≈70 Wh/km ÷ 3 riders; ≈30 Wh/km), never zero. **Shopping** (grouped into Clothing / Electronics / Home & kitchen / Everyday): cotton kurta, cotton saree, synthetic saree, pressure cooker, ceiling fan, air cooler, mixer grinder, food-delivery order, online parcel, packaged water, plastic carry bag. **Electricity:** appliance estimator (above). |
| 5 | Interactive graphs: savings buttons, compare with circle | ✅ | **"Your carbon story"** chart: buttons for **Emissions / CO₂ saved / Time credits**, ranges **30 days / 12 weeks / 12 months**, a **By category** switch that stacks transport, electricity, cooking gas, food and shopping (each legend chip toggles a category), Total / Average / "latest vs previous %" (green when it improved), and hover for exact values. **"You vs your circle"**: your line, the circle-average line and a chip per friend to add their line; Emissions or CO₂ saved; a ranked bar list. Members who haven't logged anything are listed as "no logs yet" instead of being ranked as the lowest emitters. Only members of your own circle are ever shown. |
| 6 | Time Bank: more bulletproof, verified users | ✅ | New checks on top of escrow, rotating QR, GPS and pair limits: **(a) Two phones required:** each app install sends a random ID; the server keeps only a keyed hash. The phone that showed a QR can't scan it. **(b) Shared-phone accounts:** two accounts ever used on the same phone can still trade credits but earn **no points** together. **(c) Copied GPS:** two phones reporting exactly the same position (to 10 cm) means a copied or simulated location, so presence is not verified and no points are given. **(d) Sessions under 10 minutes** earn no points. **(e) Suspension:** admins can suspend an account from the Time Bank; the user can still sign in and read, and sees a notice. **(f)** Points events now fire only after the database commits. Every signal is recorded on the exchange (`riskFlags`) and shown to admins. Accounts must have a verified email to sign in at all. |
| 7 | Admin rights and how admin is separated | ✅ | See **T-admin** below. New this round: **Risk desk** (flagged pairs with reasons and score, users with 3+ flagged trips, open disputes), **suspend / lift** with a mandatory reason, an append-only **audit log** of every admin action, and conflict-of-interest rules: an admin can't resolve a dispute they're part of, can't suspend themselves, and can't suspend another admin. |
| 8 | Falsified readings, symbols, zero data | ✅ | **Whole-day plausibility** for manual entries: per-mode km per day (walk/cycle 60, e-rickshaw 80, auto 150, … car 1,200), 20 food servings a day, 60 kg of LPG (≈4 cylinders) per 30 days. **Strict numbers:** "12abc", "0x10", "1e400", "∞", "" and Devanagari digits are refused with a clear message instead of being silently converted. Zero or negative amounts are refused. Hostile text (script tags, SQL, operator JSON, emoji, 500-character strings) is handled safely everywhere (beta test). |
| 9 | India-native factors inside the AI engine | ✅ | **21 new engine suggestions** (IND-F/T/E/W/S): dal-roti day, rajma chawal instead of mutton, veg biryani, egg curry instead of chicken, fish instead of mutton, chole instead of beef fry, chaas instead of milk, idli or poha breakfast, millet rotis, metro instead of cab, e-rickshaw last mile, electric scooter, cycling across campus, AC at 24 °C (BEE default), BLDC fan, geyser timer, cooler on dry days, pressure-cook dal and rice (PCRA), rooftop solar (PM Surya Ghar), bucket bath, steel tiffin instead of delivery. Each is priced by the **same Indian factors as the calculator**, mirrored in the engine's offline table. Older engine food keys now map to Indian items (lamb → mutton, paneer from milk yield, and so on). Existing engine tests still pass, plus 4 new ones. |
| 10 | Bugs found along the way | ✅ | **(a)** Undone carbon entries were **still counted** on the dashboard, leaderboard, challenges and analytics, because only the compensating record was excluded. Fixed everywhere with one shared rule. The test that would have caught it previously ran only on full MongoDB; totals are now computed in a way that runs on any MongoDB-compatible database, so it now runs here too. **(b)** 20 simultaneous suggestion requests from one user queued behind each other (2.2 s). They now share one engine call: 0.18 s, 14× the throughput. |

### T-admin: how administration is separated
- **Who is an admin:** accounts whose email is listed in the server's `ADMIN_EMAILS` setting **and** whose email is verified. There is no role field to edit and no API that grants admin, so it can't be self-granted. Profile updates can't touch it (security test).
- **One login, different powers:** admins sign in on the same page. The server works out `isAdmin` and the app shows the Admin link only to them. That's only cosmetic: **every `/admin/*` route is checked on the server** (`protect` + `requireAdmin`) and returns 403 to everyone else.
- **What admins can do:** usage analytics, feedback, resolve disputes (pay / refund / split), the risk desk, suspend or lift suspension, and read the audit log.
- **Limits on admins:** they can't resolve a dispute they're part of, can't suspend themselves or another admin, must give a reason for a suspension, and every action is written to an append-only audit log with who, what, whom, why and when.
- **Production next step:** two-factor sign-in for admin accounts.

### T-tests: the full campaign (28 Nov, after all changes)

| Level | Suite | Result |
|---|---|---|
| Unit | Backend (`node --test`) | **82 / 82** |
| Unit | Frontend (Vitest: components, charts, food picker, icons, language) | **55 / 55**, production build OK |
| Unit | Engine (pytest, incl. new `test_india_corpus.py`) | **175 / 175** (667 subtests) |
| Integration | Backend API + DB (incl. new `timebank-integrity.test.js`) | **61 pass, 0 fail**, 2 skipped (they need features the local stand-in database lacks; they run on MongoDB in CI). Down from 6 skipped. |
| System | `e2e/system.cjs`: whole stack, all 5 domains, regional dishes, new modes, undo, circle, two-phone QR exchange with GPS, suspension, live AI | **15 / 15** |
| Performance | `e2e/perf.cjs`: p95 latency at 1 and 20 concurrent clients | **13 / 13 within budget.** Dashboard p95 18 ms (1 client) / 286 ms (20); AI suggestions 168 ms / 191 ms; log 16 ms / 865 ms; food catalogue 69 KB |
| Load | `e2e/stress.cjs 12 25`: logging while suggestions refresh | 300 logs, **600/600 suggestion calls live from the engine**, 108 feedback, 47 undo, 0 errors (4 entries correctly refused by the LPG rule) |
| Chaos | Engine killed mid-load, restarted | **240/240 suggestion calls answered** (74 live, 166 cached); 0 engine tracebacks |
| User acceptance | `e2e/uat.cjs`: personas Priya (Chennai, veg, phone), Arjun (Kolkata, non-veg, laptop), Admin, Hindi user | **17 / 17** |
| Beta / fuzz | `e2e/beta.cjs`: 344 random taps and hostile inputs on phone and laptop | **2 / 2**: no crash, no error page, no injected script ran, triple-tapped Log never created duplicates |
| Security | `e2e/sec.cjs` | **32 / 32** |
| Accessibility | `e2e/contrast.cjs`: every text element, 16 screens × 2 devices + sign-in pages | **0 real failures** (one gradient heading is a known false positive) |
| Regression | First-time journey 18/18 · AI resilience 12/12 · UI sweep (3 devices × 2 languages) 12/12 | **all pass** |

Also verified: the per-account sign-in limiter blocked the test suites themselves after dozens of logins to one account ("Too many sign-in attempts"), which is the brute-force protection working.

### T-files changed
Backend: **`data/indianDishes.js`** (new, 134 regional dishes and the state → cuisine map), `data/scientificEmissionFactors.js` (new ingredients, light EVs, shopping items and groups), `data/activityKeyMapping.js` (India keys for the engine, Indian food mapping), **`services/carbonTracking/dashboardAggregator.js`** (rewritten: portable bucketing, daily/weekly/monthly/by-category series, circle comparison, the undo-counting fix), `services/carbonTracking/carbonCalculationEngine.js` (day plausibility, strict numbers), `services/carbonTracking/transport.js`, `services/verification/geoVerify.js`, **`services/verification/deviceTrust.js`**, **`middleware/device.js`**, `middleware/admin.js` (`notSuspended`), **`models/AdminAction.js`**, `models/User.js` (devices, suspended), `models/Transaction.js` (`riskFlags`, device), `services/timeBanking/transactionService.js`, `controllers/admin.controller.js` (risk, suspend, audit), `controllers/carbon.controller.js` (compare, strict distance), `controllers/auth.controller.js`, `services/gamification/leaderboardService.js`, `config/challengeTemplates.js`, `services/analytics/usageAnalytics.js`, `services/insights/recommendationBridge.js` (per-user in-flight sharing, India key map), `utils/units.js` (`strictNumber`), `config/constants.js`, `routes/index.js`, `app.js`. Tests: `timebank-integrity.test.js` (new), updated `verification`, `flows`, `emissionFactors`, `carbonCalculation`, `sanitize`.
Engine: `recommendations_data.py` (21 India entries), `engine_server.py` (offline India factors), **`test_india_corpus.py`**.
Frontend: **`FoodPicker.jsx`, `ApplianceEstimator.jsx`, `TrendExplorer.jsx`, `CircleCompare.jsx`, `RiskDesk.jsx`** (new), `CarbonCalculator.jsx`, `Dashboard.jsx`, `AdminAnalytics.jsx`, `Marketplace.jsx` (suspension notice), `Icon.jsx`, `api/index.js`, `api/axiosClient.js` (install ID), `i18n/strings.js`, `cc-theme.css`; tests `Charts.test.jsx`, `FoodPicker.test.jsx` (new), `Dashboard.test.jsx`. **`e2e/`**: new `system`, `perf`, `uat`, `beta` scripts.

### T-next (honest)
- Real-phone checks (camera QR, GPS, OCR) still need the HTTPS deployment.
- Food portions and light-EV energy figures are stated assumptions, shown in the app; regional dish recipes are typical home portions.
- Two-factor sign-in for admins; Hindi names for food items.

---

## S. Previous round (icons, Indian food, AI stability, security), point by point

| # | You asked for | Done? | What I did / how it works |
|---|---|---|---|
| 1 | Test everything so the app never breaks: unit, integration, user, edge cases | ✅ | Six suites plus three new browser/load suites (table S-tests). New tests written this round: engine concurrency (3), API hardening (4 integration), India food + validation + "India lens" (5 unit), injection filter (2 unit), icons (4 frontend). |
| 2 | AI engine must not go down when data is updated; must stay dynamic | ✅ | **Load test:** 12 users logging data while their suggestions refresh at the same instant (1,080 requests, with feedback and undo mixed in) → every request answered, **all 720 suggestion calls live from the engine**, engine never crashed, 48 MB memory. **Chaos test:** engine killed in the middle of that load and restarted → all 240 suggestion calls still answered (cached + rule tips while it was down). **Fix:** the engine served requests in parallel but rebuilt a user's data list in place, so two refreshes for one user could interleave; it now has a **lock per user** and one for the shared learning model. **Dynamic:** suggestions change as you log (checked 3× in a row, 12/12 each time). |
| 3 | Look at sensitive data and anything fragile that could cause failures | ✅ | Found and fixed: **(a)** the shopping category accepted a "CO₂ saved" number from the client, so anyone could inflate their savings and the leaderboard — savings are now server-only; **(b)** **double-tapping Undo** wrote two reversals (footprint went negative, points deducted twice) — now one atomic claim; **(c)** login with `{"$ne": null}` style input caused a server error — a global filter now refuses MongoDB operators in any request body with a clean 400; **(d)** an unknown food or shop item caused a server error — now a clear 400; **(e)** 0 servings was silently logged as 1 — now refused; **(f)** a completed Time Bank exchange announced its carbon record *before* the database transaction committed, so points could be given for a record that was then rolled back (and it raced with the exchange counters) — the event now fires after commit. Undo is also serialised in-process (`utils/keyedLock.js`) on top of the atomic database claim. Verified: no password hashes, tokens or other people's emails in any response; profile update can't change credits, points, admin or email; forged and `alg=none` tokens refused; 2 MB bodies refused; security headers on; CORS doesn't echo strangers. **32/32 security checks.** |
| 4 | No emoji anywhere — professional image-style icons | ✅ | One **line-icon system** (lucide, MIT licence, SVG) replaces every emoji in the app: calculator tabs, transport modes (round icon tiles that fill lime when chosen), cooking modes, diet chips, Time Bank, credit statement, dashboard cards, leaderboard (gold/silver/bronze medals), AI suggestion tiles, menus, toasts, stars, feedback, contact page. Emoji still sent by the server (older tips, challenges) are converted to icons on screen. Browser check: **zero emoji** on any app page. |
| 5 | Text must never blend with the background | ✅ | Automated contrast check of every text element on 16 screens × phone and laptop + sign-in pages, including gradient cards. **Root cause found:** the app reused an animation name from the landing page whose last frame painted numbers **dark green** — that's why the leaderboard and live-estimate numbers were unreadable. Renamed; plus fixes to footer text, sign-in subtitles, sign-in button, character counter. **Result: 0 failures** (one decorative gradient heading is a known false positive). |
| 6 | Food section for India: veg / vegan / non-veg, Indian options | ✅ | **Diet filter:** All · Vegan · Veg · Egg · Non-veg · **Jain** (no onion, garlic, potato or root vegetables), remembered on the device. **46 Indian items:** thalis and meals (North veg thali, South Indian meals, rajma chawal, chole bhature, khichdi, biryani veg/chicken, paneer, egg curry, chicken curry, fish curry for Bengal/Kerala/Goa, mutton curry), breakfasts (idli, dosa, poha, upma, aloo paratha, samosa, anda bhurji), drinks (chai, filter coffee, chaas), and single items by katori/roti/glass. Every dish is built from a **raw-ingredient recipe** shown on screen. Indian corrections: Indian beef/carabeef uses the dairy-herd/buffalo factor; mutton = goat; paneer from ~5 L milk per kg; dal uses the pulses factor. The familiar **green/brown veg mark** and a **"lower-carbon swap"** in the same diet and meal type (e.g. mutton curry → fish curry, −60%). |
| 7 | Keep checking what's missing; report | ✅ | Also fixed: **AI suggestions are now India-relevant** — tips that don't fit Indian homes are dropped (nutritional yeast, tempeh, heat pumps, ferries, "air-dry laundry"…), others use Indian names (black beans → rajma, lamb → mutton, rideshare → cab), and your **two biggest emission sources always get a tip** (e.g. LPG tip appears as soon as you log a cylinder). New food tip for any diet (e.g. "Swap some paneer curry for rajma chawal"). Remaining gaps: see S-next. |

### S-tests (28 Nov, final run)

| Suite | Result |
|---|---|
| Backend unit | **77 / 77** |
| Backend integration (incl. new `hardening.test.js`) | **47 pass, 0 fail — three consecutive runs**, 6 skipped only on the local stand-in DB (run on real MongoDB in CI) |
| Engine (Python, incl. new `test_engine_server_concurrency.py`) | **171 / 171** (591 subtests) |
| Frontend (incl. new `Icon.test.jsx`) | **46 / 46**, production build OK |
| Browser: first-time user (`e2e/first.cjs`) | **18 / 18** |
| Browser: AI resilience (`e2e/ai.cjs`) | **12 / 12**, three runs in a row |
| Browser: full click-through (`e2e/sweep.cjs`) | **12 / 12** — phone, laptop, tablet × English, Hindi; ~45 interactions each; no crash, no console error, suggestions on every device |
| Load: `e2e/stress.cjs 12 30` and `10 20` (after all fixes) | 560 logs, 1,120 suggestion calls (all live), 190 feedback, 90 undo — **0 errors** |
| Chaos: engine killed mid-load | 240/240 suggestion calls answered (84 live, 156 cached) — **0 errors** |
| Security (`e2e/sec.cjs`) | **32 / 32** |
| Contrast (`e2e/contrast.cjs`) | **0** real failures on 16 screens × 2 devices + sign-in pages |

### S-next (honest list, not future scope)
- Real-phone checks of camera QR, GPS and bill/ticket OCR need the HTTPS deployment.
- The engine's knowledge base is global; the India lens filters and renames at the edge. Writing 20–30 India-native engine entries (metro passes, BEE 5-star AC, solar rooftop subsidy PM Surya Ghar, LPG→induction) would make the learning itself India-native.
- Detailed option labels (e.g. food item names, transport mode names) are English in Hindi mode; buttons, tabs and titles are Hindi.

### S-files changed
Backend: `data/scientificEmissionFactors.js` (Indian food, diets, recipes), `services/carbonTracking/emissionFactorService.js`, `services/carbonTracking/carbonCalculationEngine.js` (validation, server-only savings, atomic undo), `services/insights/recommendationBridge.js` (India lens, relevance, food key mapping), `services/insights/recommendationEngine.js` (any-diet food swap tip, Indian wording), **`middleware/sanitize.js`**, **`utils/keyedLock.js`** (new), `services/timeBanking/transactionService.js` (event after commit), `app.js`, `controllers/auth.controller.js`; tests `emissionFactors.test.js`, `carbonCalculation.test.js`, **`sanitize.test.js`**, **`integration/hardening.test.js`** (new). Engine: `engine_server.py` (locks), **`test_engine_server_concurrency.py`** (new). Frontend: **`components/Icon.jsx`** (new), every component that showed an emoji (see item 4), `cc-theme.css`, `cc-app.css` (animation fix), `i18n/strings.js`, `package.json` (`lucide-react` 1.70.0), **`__tests__/Icon.test.jsx`**. **`e2e/`** (new folder of browser/load/security tests).

---

## R. Earlier round (cooking gas, Hindi, AI fallback, circles), point by point

| # | You asked for | Done? | What I did / how it works |
|---|---|---|---|
| 1 | Cooking gas as a carbon category, added to the reports | ✅ | New **🔥 Cooking gas** tab. **LPG**: number of cylinders (0–6) and size (14.2 kg domestic, 5 kg FTL, 19 kg commercial; Indane/Bharatgas/HP). **PNG**: SCM from the IGL/MGL/GAIL bill (0–500). Factors from IPCC 2006: LPG **2.985 kg CO₂/kg** (one 14.2 kg cylinder = **42.39 kg CO₂**), PNG **2.02 kg CO₂/SCM**. Shown on Dashboard, Admin analytics, "How we measure" and SCIENTIFIC_BASIS. Rule tip: pressure cooker and lids save ~20% gas. Engine maps it to its energy category. |
| 2 | Language module: switch and buttons become Hindi; English default | ✅ | **EN / हिं switch** in the top bar, the phone "More" sheet, Profile and sign-in pages. Translates navigation, page titles, tabs and main buttons on Dashboard, Calculator, Time Bank, AI Insights, Circles, Leaderboard, Profile, GPS trip and scanners. Remembered on the device; sets `<html lang="hi">` for screen readers; Noto Sans Devanagari font. Any missing Hindi string falls back to English, never a blank key. |
| 3 | AI recommendations must never show "server down" | ✅ | Three layers. **(a)** Server keeps your **last personalised set** from the engine; if the engine is down you get that set plus fresh rule-based tips from your own data. **(b)** No cache yet → **rule-based** tips (car, electricity, LPG, diet, time bank). **(c)** API itself unreachable → the **copy saved on the phone**, else three standard India tips. "Not for me" while the engine is down is **queued and replayed** when it returns. The page retries quietly and switches back to live suggestions by itself. Fixed on the way: the car tip never appeared (it looked for a mode called `private_car` that doesn't exist). |
| 4 | UI a bit brighter like the landing page, more interactive, no blank spaces | ✅ | Background and cards lifted one step (same olive scheme, landing page untouched). Cards: soft spotlight that follows the cursor, hover lift, press-down on tap, tab content slides in, numbers count up. Live estimate number now lime (was dark green on dark). **Time Bank on laptops**: the empty right side now holds a panel with spendable/reserved credits, open/completed exchanges, your active circle with member meter and copyable invite code. |
| 5 | First-time user journey: create circle → code → friend joins → same circle; size 5–50 | ✅ | Tested end to end in a browser (18/18). Create and Join buttons both exist on the Circles page. Code: 6 characters from a crypto-random generator, no look-alike letters (no 0/O, 1/I). The friend types it, gets *"Joined 'Hostel D' — it's now your active circle (2 members)"*, and both phones show **2 / 50**, active. Circle is "provisional" below 5 and full at 50. |
| 6 | Fix anything in time banking / carbon tracking | ✅ | **Bugs found and fixed:** (a) every new user has a personal circle, and services were posted there, so **friends couldn't see them** — now there is an *active circle* (the one you created or joined last, changeable with "Make active") and the post form has a "Who can see it" picker; (b) **you could request a service from a circle you're not in** by guessing its ID — now refused (403); (c) two people joining at the same moment could **overwrite each other or exceed 50** — now one atomic database update; (d) invite codes used `Math.random` — now crypto-random; (e) code guessing — **20 join attempts per 15 min per account**; (f) sign-up hint said "6 characters" but the rule is 8+ — fixed. |
| 7 | Best practices | ✅ | Atomic updates instead of read-modify-write; input validation at the API (code format, ranges, cylinder sizes); rate limiting per account; graceful degradation with caching; retries with limits; i18n with fallback; accessibility (`lang`, reduced motion); tests for every bug fixed. |
| 8 | PDF on Redis / S3 / Kafka and job interviews | ✅ | `docs/CarbonClock_Architecture_Discussion.pdf` (5 pages). |
| 9 | Rerun all tests | ✅ | See R-tests below. |

### R-tests (28 Nov, after all changes)

| Suite | Result |
|---|---|
| Backend unit (incl. LPG/PNG maths) | **69 / 69** |
| Backend integration (incl. new `circles.test.js`) | **43 pass, 0 fail**, 6 skipped only on the local stand-in DB (run on real MongoDB in CI) |
| Engine (Python) | **168 / 168** (591 subtests) |
| Frontend (incl. new language tests) | **42 / 42**, production build OK |
| Browser: first-time user journey | **18 / 18** — sign-up, first login with 50 credits, Hindi switch, LPG 42.39 kg, PNG 24.24 kg, create circle, wrong code message, friend joins, both 2/50 active, friend sees and requests service, laptop side panel, no page errors |
| Browser: AI resilience | **12 / 12** — live suggestions; suggestions change after logging car trips + LPG; engine killed → cached + rule tips in 26 ms with car and LPG tips; "Not for me" queued; no error wording on screen; engine restarted → live again without reload; API unreachable → phone copy; 25 parallel requests all OK |

*Still to do on real phones after deployment (needs HTTPS): camera QR scan, GPS trip, bill/ticket photo OCR.*

### R-files changed
Backend: `scientificEmissionFactors.js`, `constants.js`, `carbonCalculationEngine.js`, `recommendationEngine.js`, `recommendationBridge.js`, **`models/RecommendationCache.js`** (new), `insights.controller.js`, `gamification.controller.js`, **`utils/activeGroup.js`** (new), `utils/inviteCode.js`, `models/User.js`, `models/FriendGroup.js`, `listing.controller.js`, `matchingService.js`, `transactionService.js`, `challengeService.js`, `auth.controller.js`, `routes/index.js`, tests `carbonCalculation.test.js`, **`circles.test.js`** (new). Engine: `engine_server.py`. Frontend: **`i18n/strings.js`, `i18n/LanguageContext.jsx`** (new), `App.jsx`, `AppShell.jsx`, `AuthTopBar.jsx`, `CarbonCalculator.jsx`, `MeasureExplainer.jsx`, `Insights.jsx`, `Marketplace.jsx`, `Circles.jsx`, `Dashboard.jsx`, `Leaderboard.jsx`, `Profile.jsx`, `TripPanel.jsx`, `DocScanner.jsx`, `SignUp.jsx`, `AdminAnalytics.jsx`, `api/index.js`, `api/axiosClient.js`, `cc-theme.css`, `index.html`, **`__tests__/i18n.test.jsx`** (new).

---

## 0. Previous round (lead-architect pass), point by point

| # | You asked for | Done? | What I did / how it works |
|---|---|---|---|
| 1 | Check the colour scheme is consistent on phone, laptop and every setting; make it easier on the eyes | ✅ | **Dim olive theme** for all app pages (`cc-theme.css`), the same olive + cream family as the landing page, just deeper. Base `#13180b` (never pure black, which causes glare), cards a step lighter, hairline borders, text `#ECEEDF` (not pure white). Contrast: body 13:1, secondary 8:1, labels 5.6:1. The neon greens on the landing page are softened (65 places). Checked on iPhone SE/13, Pixel 7, iPad, 1024/1366 px laptops. |
| 2 | Look like a finished product; transitions and dynamics, but no major rebuild; keep the landing page | ✅ | Depth from elevation instead of glow; one calm primary button style (no sweeping shine); content fades up on entry with a short stagger; cards lift 2 px on hover; fields get a soft focus ring; modals blur the page behind. All of it switches off for users who choose "reduce motion". Landing page layout and videos unchanged (only its colours softened and its phone button fixed). |
| 3 | Universal, readable fonts, not "AI-looking" ones | ✅ | One family, **Noto Sans** (Google's legibility font; the Noto family also covers Hindi, Punjabi, Tamil, Bengali), replacing six decorative fonts. Monospace only for codes. |
| 4 | Replace the "N" logo with the CarbonClock clock symbol | ✅ | The "N" was a placeholder file. The clock emblem is cut from `logo1.png` and used in every nav bar, the phone top bar, the browser tab and the installable-app icons. |
| 5 | Make clicking the logo useful | ✅ | **Tap logo = refresh**: it spins, reloads the page's data and your credit balance, and shows "Refreshed". A running GPS trip is not interrupted. |
| 6 | Review the flow as architect; fix errors found in testing; test edge cases | ✅ | Bugs found and fixed this round: (a) **campus Wi-Fi lockout**: sign-in limit was per network, so the 11th student on Thapar Wi-Fi would be blocked; now per account; (b) all rate limiters **shared one counter**; (c) "SIGN IN" broke into **one letter per line** on phones; (d) dispute desk hidden if analytics failed; (e) dashboard banner labels **overlapped** on phones; (f) AI suggestions showed "5.0625 kg", now "5.1 kg"; (g) week/day boundaries used UTC, now IST. Edge cases tested: bad/huge inputs, duplicate bill, old ticket, wrong mode, duplicate request, offline, bad URL, sign-out, 15 screens × 3 devices. |
| 7 | Check every proposal feature (excluding CAD) is implemented | ✅ | Audit table in **B1**: every item is implemented. Nothing outstanding. |
| 8 | More measures so time credits can't be stolen or farmed within friend circles | ✅ | New: **escrow** (credits reserved on accept, so no double-spending and the provider is guaranteed payment; only measured time is paid, the rest returned); **passbook credit statement**; **disputes freeze credits** and an admin **dispute desk** resolves them (auto-refund after 14 days); **no cancelling after proven delivery**; **max 5 open requests**, no duplicate requests; **ring detection** (A→B→C→A earns no points). These add to the earlier rotating QR + location, measured-time billing, new-account gate and mirror-swap rule. |
| 9 | Stronger proof for transport, e.g. photo of bus ticket | ✅ | **Ticket scan**: photo of a bus/metro/rail ticket (DMRC, Namma Metro, Mumbai/Hyderabad/Chennai/Kochi/UP/Pune metros, RRTS, UTS, PRTC/PUNBUS, DTC, BEST, BMTC, MTC, state RTCs). It reads operator, date, fare and ticket number. Only today's or yesterday's ticket counts, each ticket once; a wrong mode or an impossible distance is flagged. Strongest proof is GPS + ticket together. |
| 10 | Semi-automatic readings from photos of bills, keeping manual entry | ✅ | **Electricity bill scan**: reads units (kWh), billing days, consumer number, bill date and DISCOM (24 Indian DISCOMs) and cross-checks against meter readings. You confirm or edit before saving: read values = *verified*, edited = *self-reported*. Each bill can be used once by anyone. Manual entry stays. OCR runs on the phone; the photo is never uploaded. |
| 11 | India-first; regional power grid with updated readings | ✅ | **CEA v22.0 (Aug 2026): 675 g/kWh** for FY 2025-26 (was 710). Each state is labelled with its regional grid (Northern/Western/Southern/Eastern/North-Eastern) on the calculator and profile. CEA publishes one national figure for the synchronised grid, and the app says so rather than inventing state numbers. |
| 12 | All timing in IST | ✅ | Server clock, daily caps, weekly challenges (Mon 00:00 IST), monthly charts, analytics and on-screen dates all use IST. Tests run with the server clock in UTC still pass. |
| 13 | Make sure the engine and everything still work | ✅ | Engine 168/168 tests; live check: suggestions change after logging; 30 parallel requests with no errors. |
| 14 | Production-ready extras | ✅ | GitHub Actions CI runs all test suites on every push; Render set to IST; deploy guide updated with phone tests for camera, GPS, bill and ticket. |
| 15 | Report the changes | ✅ | This document, plus updated PANEL_DEFENCE (viva Q&A), PANEL_PRESENTATION, SCIENTIFIC_BASIS (675 g), PROJECT_STATUS and both diagrams. |

**Both suggestions from this list (cooking gas, Hindi) are now done; see Section R.**

---

# Part B — Details of the latest round (lead-architect pass)

## B1. Feature audit against the original proposal (CAD / digital-twin removed from scope)

| Proposal item | Status | Where it lives |
|---|---|---|
| **O1** Friend-circle time bank: earn/store/spend, many categories, mutual confirmation, history, reputation | ✅ | Time Bank · escrow · credit statement · ratings |
| **O1** Matching | ✅ | "Matched for you" |
| **O2** Multi-domain carbon tracking (transport, electricity, food, consumption), standard formulas, dashboard, trends | ✅ | Calculator · Dashboard · "How this is measured" |
| **O2** Semi-automatic inputs ("hybrid manual + API") | ✅ **new** | Bill photo → kWh (24 Indian DISCOMs); ticket photo → mode proof; GPS trip → distance |
| **O3** Transport verification (public vs private, GPS, QR) | ✅ | GPS trace analysis · ticket scan · QR + location for rides |
| **O3** EV + regional grid | ✅ **updated** | CEA v22.0 (675 g/kWh), state → regional grid shown |
| **O4** Gamification: points, badges, circle leaderboards, challenges | ✅ | Evidence-weighted; weeks run in IST |
| **O5** Evaluation & feedback | ✅ | Feedback widget · admin analytics · dispute desk |
| AI recommendations | ✅ | LinUCB engine (fixed, thread-safe, responsive) |
| Testing, deployment | ✅ | 4 test suites + browser E2E + CI pipeline; DEPLOY.md |
| Friend networks of 5–50 | ✅ | Circles, invite codes, 50 cap, provisional < 5 |

Nothing from the (non-CAD) proposal is left unimplemented. Section B6 is what I'd do after the evaluation.

## B2. Look and feel

- **Dim olive theme (app pages).** Deeper near-black olive base, solid lifted cards, hairline borders, calm cream primary button, staggered fade-up entry and hover lift, and a blurred backdrop behind modals. Same colour family as the landing page. One small file (`cc-theme.css`); no component rewrites.

- **Real logo everywhere.** The "N" in every navigation bar was a placeholder file (`navLogo.png`). It's replaced by the clock emblem cut from `logo1.png` on the app and landing pages, and the installable-app icons were regenerated from it.
- **Logo = refresh.** Tapping the logo spins it and reloads the current page's data and your credit balance, with a "Refreshed" confirmation. A running GPS trip is not interrupted.
- **One universal font: Noto Sans.** It replaces six decorative faces (Boldonse, Space Mono, Inter, Manrope, Barlow, handwriting fonts). Google designed it for legibility in every language, and the Noto family covers Devanagari, Gurmukhi, Tamil and Bengali, so a Hindi/Punjabi UI would look the same later. Codes and formulas use Noto Sans Mono, and numbers line up in tables. Fewer fonts also means a faster first load.
- **Calmer greens across the landing page too.** The neon `#a3e635`/`#22c55e` became `#b9d46a`/`#76b77a` (65 places), matching the app's comfort palette.
- **Landing fixes found by testing.** On phones, "SIGN IN" broke into one letter per line and "IMPACT" was clipped. Both are fixed. The button no longer nests a `<button>` inside a link, so screen readers read "Sign in" instead of single letters.

## B3. Carbon tracking, India-first

- **Latest official grid factor.** CEA CO₂ Baseline Database **v22.0 (Aug 2026): 0.675 tCO₂/MWh for FY 2025-26**, down from 0.710 (v21.0) as renewables grew. Every calculation, preview, explainer, test and document is updated, and records are stamped with factor version `scientific-v3-2026-11-cea22`.
- **Regions marked, honestly.** Every state/UT is tagged with its regional grid: Northern, Western, Southern, Eastern or North-Eastern. The profile groups states by grid and the calculator shows "Punjab · Northern grid · 675 g/kWh". CEA publishes one national factor because the five grids were synchronised in 2013, and a state number would not be official. We say so on screen rather than invent one.
- **Electricity bill → automatic reading.** Tap *Scan electricity bill* and the phone camera opens. OCR runs **on the phone** (Tesseract/WebAssembly served from our own domain; the photo is never uploaded). It reads units (kWh), billing days, consumer number, bill date and the DISCOM. 24 DISCOMs are recognised (PSPCL, BSES, Tata Power-DDL, MSEDCL, Adani, BESCOM, TNPDCL, KSEB, UPPCL, JVVNL, DHBVN, WBSEDCL, TGSPDCL, APSPDCL, Torrent, CSPDCL, JBVNL, TPCODL, HPSEBL, UPCL…), which also gives the state. Meter readings (present − previous) cross-check the units. You confirm or correct the values.
  - *Verified* = values read from the photo, unedited. Edited values are saved as self-reported.
  - Each bill (consumer number + bill date) can be logged **once, by anyone**.
  - A 30–60-day bill is accepted; daily entries still work by hand.
- **Bus / metro / rail ticket → proof of mode.** *Scan ticket* reads the operator (DMRC, Namma Metro, Mumbai/Hyderabad/Chennai/Kochi/UP/Pune metros, RRTS, UTS suburban, PRTC/PUNBUS, DTC, BEST, BMTC, MTC, state RTCs), date, time, fare, route and ticket number.
  - Only today's or yesterday's ticket is accepted, and each ticket number once.
  - A bus ticket on a "metro" trip, or 300 km on one city ticket, is **flagged**.
  - Ticket + GPS trace is the strongest combination: GPS proves the distance, the ticket proves the mode.
- **IST everywhere.** Server clock (`TZ=Asia/Kolkata`), daily caps reset at IST midnight, weekly challenges run Monday 00:00 IST, monthly charts and admin analytics bucket by IST, and every date on screen is shown in IST. Tested: a log at 00:30 IST counts for the new day.
- The real tests run on OCR text from photographed sample PSPCL/BSES bills and DMRC/PRTC tickets; all fields read correctly.

## B4. Time bank — credits can't be stolen or farmed

New in this round, on top of Part A:

1. **Escrow.** When a provider accepts, the requester's credits are **reserved** (shown as "+20🔒").
   - They can't be spent elsewhere or double-booked, and the provider is guaranteed payment.
   - At completion only the measured amount is paid; the rest returns at once.
   - Cancelling returns everything.
2. **Passbook-style credit statement.** Every movement (welcome, reserved, returned, paid, earned) is an append-only line with the balance after it. It's reachable from the credit pill in the top bar. Balances always reconcile to the ledger (tested).
3. **Disputes freeze credits.** Neither side can walk off with them. Admins resolve on the new **Dispute desk** (refund or pay, never points); unresolved disputes auto-refund after 14 days.
4. **No cancelling after proven delivery.** Once the end QR is scanned, the receiver can't cancel to dodge payment; they can only confirm or dispute.
5. **Anti-spam.** At most 5 open requests per person, and no duplicate open request for the same service.
6. **Ring detection.** A→B, B→C, C→A within 72 h (credits going round a circle) moves credits but earns no points. This adds to the existing A↔B mirror-swap rule.
7. **Sign-in protection fixed for campus Wi-Fi.** Limits are now per account, plus a high per-network ceiling. Previously 10 sign-ins per 15 minutes per IP would have locked out a classroom on one Wi-Fi, and all limiters shared one counter, so feedback messages used up sign-in attempts.

## B5. Test evidence (this round)

| Suite | Result |
|---|---|
| Backend unit | **68/68** (+ IST, rate-limit namespaces) |
| Backend integration on a real DB engine | **39/39 pass**, 5 skipped (need full MongoDB): escrow, statement, disputes, anti-spam, ring, bill & ticket evidence, plus all earlier flows |
| Frontend | **39/39** incl. parsers on real OCR output |
| Engine | **168/168** |
| Browser E2E (Pixel 7, iPhone 13/SE, iPad, desktop) | 21 new checks + full QR regression: logo, font, refresh, bill OCR 342 kWh/60 d → verified, duplicate bill rejected, ticket proof, bad inputs rejected, escrow pill, dispute → admin refund, statement, offline, bad URL, sign-out, **15 screens × 3 devices with no crash and no sideways scroll** |

## B6. Architecture recommendations for after the evaluation

1. **Redis** for rate limits and ride sessions when you run more than one API instance.
2. **Cloudinary/S3** for avatars (Render's disk is wiped on deploy).
3. **Sentry** for error reports.
4. **Branch protection:** Render auto-deploys only after the new CI passes.
5. **Cooking fuel (LPG/PNG) as a fifth domain.** It's large for Indian households: a 14.2 kg LPG cylinder ≈ 42 kg CO₂ (IPCC LPG factor).
6. **DISCOM / smart-meter import** (Green Button-style) and **transit open data** (Delhi OTD GTFS) for automatic distances.
7. **Hindi/Punjabi UI** (Noto fonts already cover them).
8. **Push notifications** for "your exchange was accepted / scanned".
9. **Global scope:** per-country factor packs (DEFRA UK, EPA eGRID US, IEA), keyed by user country. Kept as future scope as requested.

---

# Earlier round (QR/GPS verification, installable app, engine fixes)

## 1. Bugs found and fixed while walking the whole journey

| # | Problem you saw | Real cause | Fix |
|---|---|---|---|
| 1 | AI suggestions **stopped updating / went blank** after logging activities | The engine compared Node's UTC timestamps (`…Z`) with local `datetime.now()` → Python raised *"can't compare offset-naive and offset-aware datetimes"* on **every** request from a user with activity, and returned nothing | Timestamps normalised on arrival + regression test |
| 2 | Engine **crashing / inconsistent** under use | The engine is multi-threaded; the Dashboard, Calculator and Insights pages all ask for recommendations at once and two threads updated the same LinUCB matrices | One global state lock around every state-changing request |
| 3 | Suggestions **never about electricity**; often only 1 suggestion | All 32 appliance keys fell into one category average, so "old AC" and "inverter AC" had identical emissions → saving 0 → hidden. The zero-filter ran *after* the top 3 were chosen, emptying the list | Per-appliance kWh table × CEA 710 g/kWh; zero-saving items dropped *before* ranking |
| 4 | Suggestions didn't react to what you just did | Patterns need weeks of history | Bounded **recency boost**: categories you logged in the last 72 h move up (max +0.08 score) |
| 5 | An *undone* activity still influenced suggestions | Reversed originals were still sent to the engine | Excluded |
| 6 | First visit after the server slept → long spinner / "Network Error" | Free hosts sleep; 30 s engine timeout | API client retries GETs while the server wakes; engine timeout 12 s + wake-up ping at sign-in; Insights reconnects by itself |
| 7 | Shared-ride code said "logged for both of you" but the **driver got nothing**; codes were lost on restart; `Math.random` codes | Codes kept in server memory | Ride sessions stored in MongoDB (auto-expire), crypto-random IDs, driver and all riders recorded |
| 8 | Typing an EV trip or bus times gave **"verified"** → full points | Verification meant "the factor is sourced", not "the trip happened" | Only device evidence (GPS trace / QR + location) earns *verified* |
| 9 | Points clawback on undo could be wrong | Clawback recomputed instead of reversing what was given | Exactly the awarded points are reversed |
| 10 | Tabs/sub-pages reset when going Back | Tab state lived only in memory | Time Bank tab and Calculator domain are in the URL (`?tab=…`, `?d=…`); Back/Forward and refresh keep your place |
| 11 | Tablet (769–900 px) showed **no navigation at all** | Landing-page nav hid its links ≤900 px but only showed its menu button ≤768 px | Phone/tablet layout (bottom tab bar) now covers everything ≤900 px |
| 12 | 72-hour timeout disputed sessions even when the receiver had scanned the end QR | No notion of proof | Proven sessions auto-complete; the timeout reuses the normal confirm path (all trust rules apply) |

---

## 2. Verification — how cheating is made pointless

### Design principle
Time credits are **zero-sum**: every credit earned is a credit someone else spent, so two friends faking an exchange only move their own credits around. We therefore protect what *does* have outside value: **leaderboard points, badges and "verified" carbon savings**. Those require evidence. A fake exchange earns nothing worth having.

### The evidence ladder

| Level | How it's earned | What you get |
|---|---|---|
| **Self-reported** | Both tapped *Confirm* | Credits move. **0 points.** Linked carbon saving recorded as *unverified* (half weight) |
| **QR verified** | Start + end QR scanned (remote help / tutoring) | Full points, verified saving, credits on measured time |
| **QR + location** | QR scans **and** both phones within ~150 m at each scan (in-person services) | Full points, verified saving |
| **QR + GPS trip** | Above + a GPS trace of the ride (ride shares / errands) | GPS-measured distance replaces the typed one |

### Mechanisms (all server-side; the phone is never trusted)
1. **Rotating QR codes.** A code is `HMAC-SHA256(server secret, transaction id, phase, 30-second time step)`, shown as a QR plus six characters. It can't be forged, it's tied to one exchange and one phase (start/end), and it's valid ≤ 90 s. A screenshot sent on WhatsApp earlier won't work. Nothing is stored, so restarts don't break it.
2. **Co-location.** Each scan compares the provider's and receiver's phone locations, allowing for GPS accuracy (tolerance 150–400 m). Relaying the code to someone elsewhere fails this check.
3. **Measured time.** Credits paid = `min(agreed hours, measured minutes + 10 min grace)`, rounded up to 15 minutes. The lower claim still wins.
4. **GPS trip analysis** (`geoVerify.js`). From the raw points the server recomputes distance, duration and speed. It drops inaccurate fixes (>80 m) and jitter, excludes "teleports" (>250 km/h jumps) and flags >2 of them as spoofing. It checks the average speed against the band for the claimed mode: walking/cycle ≤ 32, bus 4–75, metro 8–130, car ≤ 130 km/h. A trace must also start with the session.
5. **Sybil guard.** A brand-new account (possibly a throwaway created to donate its 50 welcome credits) **cannot complete any exchange without a QR scan**. Self-report unlocks after one verified exchange or 14 days of account age.
6. **Mirror-swap detection.** A gives B 2 h, then B "gives" A 2 h within 72 h → credits move, no points.
7. **Evidence-weighted carbon points.** Verified savings count in full. Self-reported savings count at half weight, capped at 20 points a day, so typing "300 km by cycle" earns at most 20. Flagged records earn 0.
8. **Existing guards still apply:** ≤5 exchanges per pair per week, ≤8 h per provider per day, pair-dominance (>50% with one partner) stops scoring, mutual confirmation, append-only carbon ledger, one record per person per transaction/ride (unique index), atomic seat claim for rides.

### How each transport type is covered

| Transport | How it's recorded | How it's verified |
|---|---|---|
| Walk / cycle, two-wheeler, cars, EV, auto | **Start trip / Stop trip** (GPS) or type km | GPS trace + speed band → *verified* or *flagged*; typed → *self-reported* |
| Bus, metro / rail | GPS trip, or km + start/end times | GPS → *verified*; typed times → speed plausibility only (*unverified*, impossible speeds *flagged*) |
| Shared ride (friends) | Driver: GPS trip or km → **Show ride QR**; riders scan | QR + location for every rider; driver and riders each get their share |
| Ride share / errand via Time Bank | QR check-in/out + optional GPS trip | QR + location (+ GPS distance) |
| Electricity, food, goods | Typed | Self-reported (we can't read a meter); smart-meter/bill import is future scope |

**Honest limits to state in the viva:** a phone's GPS can be spoofed by a determined user with developer tools. Speed bands, jump detection, co-location and half-weight caps limit the damage but can't eliminate it. Bus and car at the same speed can't be told apart by GPS alone. Future scope: transit-ticket QR (e.g. DMRC tickets) or operator APIs.

---

## 3. How time banking now links more tightly to carbon

- **Verified carbon from verified service.** The carbon record a linked exchange creates is *verified* only if the exchange was proven. A fake ride share no longer produces "verified" savings.
- **GPS distance instead of a typed estimate** for ride shares and errands, so the saving is measured, not guessed.
- **Shared rides outside the Time Bank** credit **driver and riders** (emissions split by headcount), all confirmed by the same QR + location mechanism.
- **One trust system for both halves.** The same proof codes, GPS analysis and trust policy serve time banking and carbon tracking (`Backend/src/services/verification/`).

### How you earn

| Action | Credits | Points |
|---|---|---|
| Provide a verified service | +10 per measured hour (paid by receiver) | +20 (+15 first time with a new person) |
| Receive a verified service | −10 per measured hour | +10 |
| Self-reported exchange | moves as agreed | 0 |
| Log any activity | — | +5 |
| Verified saving | — | +2 per kg CO₂e |
| Self-reported saving | — | +1 per kg (max 20 / day) |
| Weekly challenge | — | as listed on the challenge |

---

## 4. UI / UX changes

- **Phone and tablet layout (≤900 px):** compact top bar plus a **bottom tab bar** (Home · Log · **Scan** · Time Bank · More) within thumb reach. Modals become bottom sheets. Touch targets are at least 44 px and inputs are 16 px, which stops iOS zooming in. It respects notches and the home indicator, and the feedback button shrinks to an icon. No page scrolls sideways at 320–1366 px.
- **Laptop:** unchanged landing-page navigation, plus a Scan button and an Install button.
- **Installable app (PWA):** manifest, icons, service worker, offline page, and home-screen shortcuts (Scan / Log / Time Bank). On Android/Chrome/Edge use *Install app*; on iPhone, Share → *Add to Home Screen*. It opens full-screen like a native app with no app store, and it's one codebase for every device.
- **Calmer palette:** the neon lime accent is ~35% less saturated, the background is slightly deeper, and the glowing orbs are dimmer. Secondary text is brighter so it meets AA contrast. Toasts match the olive theme. Visible keyboard focus and a *Skip to content* link were added, and the app respects *reduce motion*.
- **New screens/components:** verified-session sheet with a 4-step progress tracker and rotating QR with a countdown; camera scanner (works on iOS Safari too, with a type-the-code fallback); live GPS trip card (km, time, speed, accuracy); a "Trip recording" pill visible on every page; *Confirm & rate* dialog with stars; verification chips on every record.
- **"How this is measured & verified"** panel under the calculator gives the exact formula, factor table, sources, how to read kWh from your bill, and the verification ladder.
- **Nothing gets lost:** a running GPS trip continues across pages and reloads, and tabs and domain are kept in the URL. Pages refresh by themselves when the other person scans.

---

## 5. Test evidence (run on 28 Nov)

| Suite | Result |
|---|---|
| Backend unit | **64 / 64 pass** |
| Backend integration (real database via FerretDB, a MongoDB-compatible server) | **30 / 30 pass**, 5 skipped. Those 5 use aggregation operators FerretDB lacks and run on real MongoDB/Atlas |
| Frontend (Vitest) | **32 / 32 pass** |
| Engine (pytest) | **168 / 168 pass** |
| Live engine + API | Recommendations change after car trips, electricity and dismissals. 30 parallel requests: 0 errors, all from the engine |
| Browser end-to-end, two phones | Request → accept → *no-QR refused for new account* → start QR **decoded from the camera** (33 m apart, verified) → end QR scanned → confirm & rate → `COMPLETED · qr_colocated · eligible`. Ride QR → driver sees rider. GPS bus trip → *GPS-verified*. Trip pill shown on other pages. Back button returns to the previous page. 0 page errors |
| Devices | iPhone 13, iPhone SE, Pixel 7, iPad, 1024 px and 1366 px laptops: 0 horizontal overflow, correct navigation on each |

Not verifiable here: real phones over the internet (camera and location need HTTPS, which Vercel provides). Do the smoke test in DEPLOY.md §7 on two real phones.

---

## 6. Files added / changed (for the code walkthrough)

**Backend:** `services/verification/{proofCodes,geoVerify,trustPolicy}.js` (new) · `services/carbonTracking/rideSessionService.js`, `models/RideSession.js` (new; replaces the in-memory ride codes) · `transactionService.js` (issue/scan/trace, trust gates, measured billing) · `confirmationTimeout.js` · `pointsService.js` (evidence-weighted) · `carbon.controller.js` (GPS trips, rides) · `models/{Transaction,CarbonActivity,User}.js` · `data/activityKeyMapping.js` (appliances) · `recommendationBridge.js` · routes · tests `unit/verification`, `unit/activityMapping`, `integration/verification`.

**Engine:** `engine_server.py` (timestamp fix, state lock) · `orchestrator.py` (pre-rank filter, recency boost) · `recommendation_engine.py` (optional `score_adjust`) · `state_persistence.py` (shared lock) · two regression tests.

**Frontend:** `components/{ProofSession,QrScanner,QrCode,TripPanel,MeasureExplainer}.jsx` (new) · `hooks/{useTripRecorder,usePwaInstall}.js` (new) · `utils/{geo,appEvents}.js` · `AppShell.jsx` (bottom bar, global scanner, install) · `Marketplace.jsx`, `CarbonCalculator.jsx`, `Insights.jsx` · `cc-mobile.css` (new) · `public/` (manifest, service worker, icons, offline page) · `index.html` · `vercel.json` (camera/location permission policy, service-worker headers).

---
