# Browser and load tests (Playwright)

These run against a **live local stack**, not mocks:

| Script | What it proves |
|---|---|
| `first.cjs` | First-time user: sign-up → first login → Hindi switch → LPG/PNG → create circle → friend joins with code → same circle → service request |
| `ai.cjs` | AI suggestions are live, change with data, survive the engine being killed (cached + rule tips), queue feedback, reconnect by themselves |
| `sweep.cjs` | Clicks every screen, tab, diet chip, transport mode and dialog on phone, laptop and tablet, in English and Hindi; fails on any crash or console error |
| `stress.cjs [users] [rounds]` | Many users logging data while their suggestions refresh at the same instant, with feedback and undo mixed in |
| `sec.cjs` | Injection, mass-assignment, token forgery, other people's data, bad inputs, body size, headers, CORS |
| `system.cjs` | Whole stack end to end: all five carbon domains incl. regional dishes and new modes, undo, circle + comparison, a two-phone QR exchange with GPS, suspension, live AI |
| `perf.cjs` | p50/p95/max latency and throughput per endpoint at 1 and 20 concurrent clients, against budgets |
| `uat.cjs` | Personas in a real browser: Priya (Chennai, vegetarian, phone), Arjun (Kolkata, non-veg, laptop), an admin, a Hindi user |
| `beta.cjs` | Monkey/fuzz: random taps + hostile input (script tags, SQL, operator JSON, emoji, huge strings) on every screen; triple-tap duplicate check |
| `timebank.cjs` | 3 users in one circle on 3 phones: fairness (same work = same credits/points), mirror swap, A→B→C→A ring, one-phone fraud, copied GPS, 2-minute sessions, theft attempts, 5 simultaneous confirms, credit conservation |
| `pageload.cjs` | Launch check: first paint, sign-in → dashboard, cold navigation and layout shift on a phone over throttled 4G with a 4× slower CPU |
| `aidyn.cjs` | AI stays dynamic: live on open, one insights call per log, fallback when the engine is stopped, automatic reconnect, refresh re-calls the engine. Needs the demo accounts (`npm run seed:demo` with `DEMO_PASSWORD`) and `ENGINE_DIR` if the engine is not at `../engine`. It stops and restarts the engine itself |
| `pmaudit.cjs` | Final PM audit: every screen on phone, tablet and laptop — counts API calls per screen (flags repeats), horizontal overflow and console errors |
| `quick.cjs` | "Your usuals" one-tap logging on phone and laptop: chips appear, a double tap logs once, each log carries a one-time id, Undo in the toast reverses it, readable names, no sideways scroll, no console errors |
| `help.cjs` | Design-board flow with two people on two devices: dashboard quick actions → Asha asks for help (phone) → Ravi takes it (laptop) → credits reserved → deadline passes → "is the work done?" → extend → Ravi drops out with a reason → reliability recorded, request reopens, credits freed. Needs the demo accounts (`npm run seed:demo`) and `MONGO_URI` |
| `srs_audit.cjs` | Final acceptance audit: every objective and methodology bullet of the CPG-266 proposal (time credits, multi-domain carbon, transport verification, EVs, gamification, evaluation, privacy) checked live — 51 checks, writes `srs_result.json`. Admin checks need `asha@test.dev` in `ADMIN_EMAILS` |
| `contrast.cjs` | Text-vs-background contrast on every screen (WCAG AA 4.5:1, 3:1 for large text), including gradient cards |
| `abuse.cjs` | QA round (29 Nov): 87 attempts to cheat or break the rules — time-bank hours, escrow, cancels and disputes, scans, GPS teleports, shared rides on one phone, circles, challenges, leaderboards, sign-up tricks, the engine API — plus run-wide invariants (credits conserved, no negative balance, no server errors). Needs `DB_URI` (a **local test** database, never Atlas Prod) and `ENGINE_SHARED_SECRET` matching the engine |
| `uiabuse.cjs` | QA round: 12 clumsy-user checks in Chromium — double clicks on Log / Post / Request, Back after sign-out, a damaged saved login, going offline mid-log, 50-character names on phone and laptop, unknown pages, script-like text. Uses the demo accounts (`npm run seed:demo`) |

Start the stack (MongoDB, `Backend` on :5000 with `CLIENT_URL=http://localhost:4173`, `engine/engine_server.py` on :8421, `Frontend` built and served with `npx vite preview --port 4173`), seed the two demo users `asha@test.dev` / `ravi@test.dev` (password `Str0ng!Passw0rd`, verified), then:

```bash
npm i -D playwright axe-core
node e2e/system.cjs && node e2e/timebank.cjs && node e2e/perf.cjs && node e2e/pageload.cjs && node e2e/first.cjs && node e2e/ai.cjs && node e2e/uat.cjs && node e2e/beta.cjs && node e2e/sweep.cjs && node e2e/stress.cjs 8 25 && node e2e/sec.cjs && node e2e/contrast.cjs && node e2e/aidyn.cjs && node e2e/pmaudit.cjs && node e2e/quick.cjs && node e2e/help.cjs && node e2e/abuse.cjs && node e2e/uiabuse.cjs
```

The sign-in limiter allows only a handful of attempts per account in 15 minutes, so restart the API between full runs (it is working as intended when it blocks the tests).
