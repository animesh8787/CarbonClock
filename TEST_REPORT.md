# CarbonClock test report (2 December 2026, updated 3 December)

Run on Windows 11, Node 24.11.1, Python 3.11.9, throwaway local MongoDB. All data was synthetic. The first run changed no product code; on 3 December all confirmed bugs were fixed and the suites rerun. CI and production use Node 22, which was not tested here.

## 1. Results

| Suite | Total | Pass | Fail | Notes |
|---|---|---|---|---|
| Backend unit + integration | 251 | 249 | 0 | 2 skipped |
| Frontend (Vitest) | 94 | 94 | 0 | `vite build` passed |
| Engine (pytest), live backend | 180 | 180 | 0 | |

- Existing tests before any additions: backend 109 integration passed (2 skipped), all unit tests passed, frontend 84/84.
- Unit tests gave the same results with `TZ` = Asia/Kolkata, UTC and America/Los_Angeles.
- `money`, `api.edge`, `credits`, `flows` and `timebank-integrity` integration files on a **standalone** MongoDB (no transactions): 70 pass, 0 fail.
- Backend coverage (measured on 2 December, before the fixes and the last tests): lines 92.5%, branches 83.6%, functions 84.9%. Frontend and engine coverage were not measured.

## 2. Confirmed bugs

### High: credits or exchanges go wrong (all fixed 3 December)
| ID | Problem | Fix |
|---|---|---|
| 06 | A provider near the 400-credit cap could accept an exchange that could never be completed | Accept is refused (409) if balance + own reservations + earnings already due would pass 400; one accept at a time per provider |
| 07 | A server death mid-settlement left `settlingAt` set and the exchange blocked forever | A claim older than 5 minutes counts as abandoned; the retry never pays twice |
| 09 | The 72-hour job could overwrite a just-completed exchange as `DISPUTED` | It only updates exchanges that are still `EXECUTED`, unclaimed and unpaid |
| 08 | Cancel succeeded while a settlement claim was set | Cancel and dispute take the same claim and refuse a paid exchange |

Limits that remain: on standalone MongoDB a crash in the instant between paying and recording `escrow.state` could still allow a second attempt; a paid but unfinished exchange waits for a user to confirm again if the job cannot auto-complete it; exchanges already accepted over the cap before this fix are not repaired. The cap check counts one server instance for simultaneous accepts.

### Medium (all fixed 3 December)
| ID | Problem | Fix |
|---|---|---|
| 14 | A ride join answered 400 after the rider was already logged (driver over the daily km cap) | The join succeeds and says the driver's share couldn't be added; the next rider retries it |
| 16 | Location permission denied: the trip stayed "recording" forever | Recording stops; points already captured are kept |
| 17 | The service worker stored error pages as the offline app shell | Only successful responses are cached; cache version bumped to drop poisoned caches |
| 18 | The service worker cached a failed `/assets` download permanently | Same fix as 17 |
| 03 | A future-dated electricity bill was accepted | Refused |
| 05 | Item names such as `toString` were not refused | Own-property checks for food, consumption and cylinder size |
| 19 | One malformed activity emptied the engine's whole answer | The bad record is skipped |
| 15 | Admin "activities per active user" divided all-time activities by 30-day users | Both now cover 30 days |
| 13 | Queued suggestion feedback was lost if replaying it failed | Failed items are queued again (a 400 or 404 is dropped) |
| 12 | A zero-emission month showed "NaN%" | That tip is skipped |

### Low (all resolved 3 December)
| ID | Problem | Resolution |
|---|---|---|
| 01 | A numeric transport mode with a fast GPS trace gave 500 | Fixed: now a 400 |
| 02 | A location with an unreadable longitude was reported "known, apart" | Fixed: reported "unknown" |
| 04 | Range error messages did not match the accepted values (servings, quantity, cylinders) | Messages corrected |
| 20 | Wrongly typed feedback fields gave 500 | Fixed: 400 |
| 21 | The admin page requested disputes, risk and audit twice | Fixed: the desks stay mounted while loading |
| 22 | Contact heading reported at contrast 1.51 | **Not an app bug:** `e2e/contrast.cjs` misread gradient text. Script corrected; page unchanged |
| 23 | The engine's first recommendation scored differently from later ones | **Not an app bug:** a sample activity sat exactly on the 72-hour recency cutoff, so the test depended on the clock tick. Test now seeds one minute in the past |

### Suspected but not reproduced
- The 5-open-exchange and 3-open-help-post limits hold under 10 parallel requests (per-user lock; **one server instance only**). IDs 10 and 11 are unused.
- Daily carbon cap holds under parallel logging.
- No 5xx from hostile bodies on 22 write routes or hostile query strings on 14 read routes. Some later requests may have been stopped by rate limiters before reaching validation.
- A string `distanceMetres` cannot reach the calculator through the API.

## 3. Synthetic data (`Backend/scripts/synthRun.js`)

| | S | M |
|---|---|---|
| Users / circles | 20 / 2 | 500 / 50 |
| Activities / exchanges | 163 / 60 | 4,372 / 1,492 |
| Server errors | 0 | 0 |
| Broken invariants | 0 | 0 |
| Slowest p95 (leaderboards) | 377 ms | 309 ms |

Both sizes ran on 2 December; M was rerun after the fixes with 0 server errors and 0 broken invariants (the table shows the first run). Invariants: total credits conserved; balances within 0..400 and equal to the statement; held credits equal open escrow; points equal the ledger; no stuck settlement; no bill reused; no double undo; walking cap respected; ranks without gaps. Data is only a few hours old, so long-history behaviour is not exercised.

## 4. End-to-end scripts (local stack, Chromium)

Rerun on 3 December after all fixes.

| Result | Scripts |
|---|---|
| All checks passed | system 15, timebank 27, perf 13, pageload 7, first 18, uat 17, beta 2, sweep 12, sec 32, pmaudit 51, quick 14, help 12, srs_audit 51, abuse 89, uiabuse 12 |
| stress (8 users, 25 rounds) | Completed |
| contrast | 0 findings |
| ai 12/12, aidyn 7/7 | With temporary Windows copies (below). A first run failed 4 checks and passed fully after a leftover test engine was stopped |

pageload failed 2 sign-in paint budgets on 2 December and has passed since. It is a throttled timing test on one machine; no fix targeted it.

## 5. Test-environment problems (not app bugs, worth fixing)
- `e2e/ai.cjs` and `aidyn.cjs` use `pkill`/`setsid`, so on Windows the engine never stops and the results are meaningless. The Windows copies leave the restarted engine running on :8421; stop it before the next run.
- Without a reachable Node backend on Windows, engine tests stall (each refused factor call is slow) and HTTP tests time out. With a backend on :5000 the suite takes about 5 s.

## 6. Not covered
- **Real data:** electricity/LPG bills and tickets through OCR, phone GPS traces, two physical phones, PWA install on Android/iOS, real email delivery.
- 1-hour soak, 5,000-user dataset, full-stack timezone matrix.
- Frontend: no new component tests for AuthContext, `useInsights`, Calculator, Marketplace/ProofSession, QrScanner, auth pages, Profile, Circles (the browser scripts touch several).
- Backend gaps seen in coverage: contact and profile (avatar) controllers, recommendation preview, parts of email, rule-engine tips, insights bridge, engine auth.
- Planned but not written: failure injection for points ledger and legacy no-escrow retry, auth rate-limiter windows, avatar upload abuse, engine-state size limits.

## 7. How to rerun
```powershell
cd Backend; npm test; npm run test:integration
```
```powershell
cd Frontend; npm test
```
```powershell
cd Backend; node scripts/synthRun.js 500
```
Engine: start the backend on :5000 with the same `ENGINE_SHARED_SECRET`, then run `python -m pytest` in `engine/`.

New files: `Backend/tests/unit/core.edge.test.js`, `Backend/tests/integration/money.edge.test.js`, `api.edge.test.js`, `Frontend/src/__tests__/client.edge.test.js`, `engine/test_edge_server.py`, `Backend/scripts/synthRun.js`.
