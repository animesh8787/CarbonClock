# CarbonClock — Deployment Guide (first-time deployer edition)

> A step-by-step version of this guide, starting from opening the project in VS Code, is in the shared doc "CarbonClock — Deployment Guide". Both say the same thing; the doc is easier to tick off.

Goal: put the whole product on the internet so anyone with a link can use it.
Time needed: **about 90 minutes the first time** (most of it waiting for builds).
Cost: **₹0** on free tiers (see §9 for the one catch about sleeping servers).

---

> **Before anything else:** read `API_INTEGRATIONS.md` for the list of outside services (only Atlas, Resend and hosting are required).

## 0. What you are deploying

CarbonClock is **four pieces**. Each lives somewhere different:

```
 Browser ──► [1] FRONTEND  (React)        → Vercel      static files, free
                │
                ▼  https calls
             [2] API       (Node/Express)  → Render      free web service
                │   │
                │   └─► [3] ENGINE (Python LinUCB) → Render   free web service
                ▼
             [4] DATABASE  (MongoDB)       → Atlas       free M0 cluster
```

The **only** things that connect them are web addresses (URLs) and two secrets. Almost every deployment problem is a wrong URL or a mismatched secret — keep §8 (troubleshooting) handy.

**Order matters:** Database → Secrets → GitHub → Render (API + engine) → Vercel → fill in the URLs → Email → Test.

You will write down some values as you go. Keep a scratch note open with these headings:

```
MONGO_URI        =
JWT_SECRET       =
ENGINE_SECRET    =
API_URL          =   (https://....onrender.com)
ENGINE_URL       =   (https://....onrender.com)
FRONTEND_URL     =   (https://....vercel.app)
```

> **Never paste these into the code, a chat, or GitHub.** Only into the hosting dashboards.

---

## 1. Database — MongoDB Atlas, a separate *Prod* project (15 min)

Your laptop already uses an Atlas **Dev** project (`SETUP.md`). The live site gets
its **own** project, user, password and database, so nothing you do locally can
touch real users. (Atlas allows one free cluster per project, so Dev and Prod
are two projects.)

1. Go to **mongodb.com/atlas** → top-left project menu → **New Project** → name it
   `CarbonClock-Prod` → **Create** a cluster → choose **M0 (Free)**.
2. Provider **AWS**, region **Mumbai (ap-south-1)** (closest to you; faster).
3. **Security → Database Access → Add New Database User**
   - Username `cc_prod`, **Password: use only letters and numbers** (special characters must be URL-encoded and are a classic source of "authentication failed"). Use a password different from `cc_dev`'s and keep it in a password manager, not in any `.env` on your laptop.
   - Privileges: *Read and write to any database*.
4. **Security → Network Access → Add IP Address → "Allow access from anywhere" (0.0.0.0/0).**
   Render's free servers have changing IP addresses, so you cannot whitelist one. The database is still protected by the long password.
5. **Database → Connect → Drivers** → copy the connection string. It looks like:
   `mongodb+srv://cc_prod:<password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority`
   - Replace `<password>` with your password.
   - **Add the database name** after `.net/`:
     `mongodb+srv://cc_prod:YOURPASS@cluster0.abcde.mongodb.net/carbonclock?retryWrites=true&w=majority`
   → save as **MONGO_URI**. It goes in exactly one place: Render → `carbonclock-api` → Environment.

Atlas M0 is a replica set, so the app's atomic credit transfers (transactions) work exactly as designed. MongoDB 5.0+ is required by the analytics page; Atlas M0 is newer than that.

---

## 2. Generate fresh production secrets (2 min)

> Generate these **new**, here, for production. Never reuse your laptop's values, and never the development `ENGINE_SHARED_SECRET` that was shared during development.


In PowerShell (you have Node installed):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # → JWT_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # → ENGINE_SECRET
```

Run each once and save the outputs. **These are new values — do not reuse the old development secret** (it was shared in chat earlier, so treat it as compromised).

---

## 3. Put the code on GitHub (10 min)

Render and Vercel deploy *from GitHub*, so the project must be there.

1. Create a free account at **github.com** → **New repository** → name `carbonclock` → **Private** → *don't* add a README → Create.
2. In PowerShell, in the folder that contains `Backend`, `Frontend`, `engine` and `render.yaml`:

```powershell
git init
git add .
git status          # CHECK: no ".env" file and no "node_modules" in this list
git commit -m "CarbonClock production release"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/carbonclock.git
git push -u origin main
```

The included `.gitignore` already excludes `.env`, `node_modules`, `.venv` and build output. If `git status` ever shows a `.env`, stop and run `git rm --cached Backend/.env`.

---

## 4. Backend on Render — API + engine (25 min)

Render reads `render.yaml` and creates **both** services for you.

1. **render.com** → sign up with GitHub → **New → Blueprint** → pick the `carbonclock` repo → **Apply**.
2. It will create `carbonclock-api` and `carbonclock-engine` and ask for the variables marked *sync: false*. Because the services don't have URLs yet, use **placeholders for the URL fields now and fix them in step 4.4**:

| Service | Variable | Value now |
|---|---|---|
| api | `MONGO_URI` | your MONGO_URI |
| api | `ENGINE_SHARED_SECRET` | ENGINE_SECRET |
| api | `CLIENT_URL` | `https://pending.example` |
| api | `FRONTEND_URL` | `https://pending.example` |
| api | `BACKEND_URL` | `https://pending.example` |
| api | `RECOMMENDATION_ENGINE_URL` | `https://pending.example` |
| api | `ADMIN_EMAILS` | your own email (this lets you open the analytics page) |
| api | `RESEND_*`, `CONTACT_RECEIVER_EMAIL` | leave blank for now (§6) |
| engine | `ENGINE_SHARED_SECRET` | **exactly the same** ENGINE_SECRET |
| engine | `NODE_BACKEND_URL` | `https://pending.example` |

   (`JWT_SECRET` is generated by Render automatically — you don't need to paste your own.)
3. Node 22 (`NODE_VERSION`, the version every test ran on), Python 3.12.7 and `TZ=Asia/Kolkata` are already set in `render.yaml`. Wait for both to show **Live** (3–8 minutes). Click each service and copy its address:
   - API → **API_URL** (e.g. `https://carbonclock-api.onrender.com`)
   - engine → **ENGINE_URL**
4. **Now replace the placeholders** (service → *Environment*; each save redeploys automatically):
   - api: `BACKEND_URL` = API_URL · `RECOMMENDATION_ENGINE_URL` = ENGINE_URL
   - engine: `NODE_BACKEND_URL` = API_URL
   - (`CLIENT_URL` / `FRONTEND_URL` come after Vercel, §5)
5. **Check:** open `API_URL/api/v1/health` → you should see `"db":"connected"`.
   Open `ENGINE_URL/health` → `{"status":"ok"…}`.

> If the API says **"Cannot start in production – missing: …"** in its logs, that is the safety check telling you exactly which variable is empty. Fill it in.

---

## 5. Frontend on Vercel (10 min)

1. **vercel.com** → sign up with GitHub → **Add New → Project** → import `carbonclock`.
2. **Root Directory → `Frontend`** (important!). Framework should auto-detect as *Vite*.
3. **Environment Variables:** `VITE_API_URL` = `API_URL/api/v1`
   e.g. `https://carbonclock-api.onrender.com/api/v1` (**must** end with `/api/v1`).
4. **Deploy.** Copy the address Vercel gives you → **FRONTEND_URL** (e.g. `https://carbonclock.vercel.app`).
5. **Go back to Render → api → Environment** and set:
   - `CLIENT_URL` = FRONTEND_URL
   - `FRONTEND_URL` = FRONTEND_URL
   (no trailing slash). It redeploys in ~2 minutes.

Vercel's `vercel.json` already handles page refreshes on routes like `/dashboard` (otherwise you'd get 404s).

> `VITE_API_URL` is baked in when the site is **built**. If you ever change it, you must **redeploy** the frontend.

---

## 6. Email (Resend) — read this before demo day (15 min)

Without email, new users can't verify their account and so can't sign in.

1. **resend.com** → sign up → **API Keys → Create** → copy it.
2. In Render → api → Environment: `RESEND_API_KEY` = the key, `RESEND_FROM_EMAIL` = `CarbonClock <onboarding@resend.dev>`, `CONTACT_RECEIVER_EMAIL` = your email.

**The catch:** with the free test sender `onboarding@resend.dev`, Resend only delivers to **the email you signed up to Resend with**. To email *anyone*, you must **verify a domain you own** (Resend → Domains → add the DNS records at your registrar, then use e.g. `CarbonClock <no-reply@yourdomain.com>`). A domain is ~₹100–800/year.

**If you have no domain by the panel date** — three workable fallbacks:
- **Pre-create demo accounts** with your own email and verify them beforehand.
- **Get the link from the logs:** if sending fails, the API prints the verification link in **Render → api → Logs** (search `Verification link`). Open it yourself to verify that user.
- **Verify by hand:** Atlas → Browse Collections → `users` → edit the user → set `isVerified` to `true`.

---

## 7. Smoke test — do all of this on the live site (15 min)

- [ ] `API_URL/api/v1/health` shows `db: connected`; `ENGINE_URL/health` is ok.
- [ ] Open FRONTEND_URL → landing page loads, logo and fonts correct.
- [ ] Sign up → verification email (or log link) → verify → sign in → **dashboard opens**.
- [ ] Calculator: log **two** different activities (both must save).
- [ ] Circles → copy your invite code. In a private window, sign up a second user and join with it.
- [ ] Time Bank **on two phones** (camera + location need the live HTTPS site, not localhost over Wi-Fi): A posts a service; B requests; A accepts → A taps **Start session** (QR) → B taps **Scan start QR** → later A **End session**, B scans → B **Confirm & rate** → credits move, chip says *QR + location verified*, carbon record appears for B.
- [ ] Calculator → Transport → **Start trip**, walk for 2+ minutes, **Stop** → **Verify & log trip** → history shows *GPS verified*.
- [ ] Calculator → Shared ride → A *Show ride QR*, B *Scan the driver's QR* → both get a record.
- [ ] On Android Chrome: menu → **Install app** (or the *Install app* button in More). On iPhone Safari: Share → **Add to Home Screen**. Open it from the home screen — it runs full-screen.
- [ ] AI Insights loads and shows suggestions; press *Accept* on one.
- [ ] Leaderboard and weekly challenges render.
- [ ] Feedback button (bottom-right) → send one.
- [ ] Sign in as the `ADMIN_EMAILS` account → footer link **Admin analytics** → numbers and your feedback appear.
- [ ] Refresh on `/dashboard` (no 404).

If anything fails, go to §8.

---

## 8. Troubleshooting

| Symptom | Almost certainly | Fix |
|---|---|---|
| Browser console: **CORS error** | `CLIENT_URL` doesn't match the Vercel address exactly | Set `CLIENT_URL` = exact origin, `https://…`, **no trailing slash**; several allowed, comma-separated |
| Every request **fails / network error** | `VITE_API_URL` wrong or missing `/api/v1` | Fix in Vercel env → **Redeploy** |
| First load takes **30–60 s** | Free Render service was asleep | Normal on free tier; see §9 |
| "Cannot start in production – missing …" | Env var empty | Fill the ones listed |
| `/health` shows `db: disconnected` | Bad `MONGO_URI` / IP not allowed / special chars in password | Re-check §1 steps 3–5 |
| "AI engine offline"/fallback suggestions | `ENGINE_SHARED_SECRET` differs between services, or `RECOMMENDATION_ENGINE_URL` wrong | Make both secrets identical; check engine `/health` |
| Login says **too many attempts (429)** | Rate limit (10 tries / 15 min) | Wait 15 min. If it hits *everyone* at once, `trust proxy` is the cause — already enabled in this build |
| Verification link goes to **localhost** | `FRONTEND_URL` not set | Set it to the Vercel address |
| Avatar images broken | `BACKEND_URL` missing/wrong | Set it to the API address |
| Avatars vanish after a redeploy | Free hosts have temporary disks | Expected; re-upload (cloud storage is future work) |
| Admin page redirects to dashboard | Your email isn't in `ADMIN_EMAILS`, or isn't verified | Add it, save, sign out/in |
| **Camera / QR scanner won't open** | Page isn't on HTTPS (cameras need it), or permission denied | Use the Vercel `https://` URL; allow camera in browser settings; "Type the code instead" always works |
| "This QR was shown on this same phone" | Same phone used to show and scan | Intended — the receiver scans with **their own** phone |
| GPS says "not verified" / far apart | Indoors, weak GPS, or location off | Allow location, step near a window; QR-only still moves credits (just fewer points) |
| "… isn't plausible" when logging | Whole-day limit hit (e.g. >60 km walking, >20 servings, >4 LPG cylinders / 30 days) | Intended anti-cheat; check the number typed |
| "Your Time Bank access is paused" | An admin suspended the account | Admin → Risk desk → Lift suspension (reason is logged) |
| Charts look empty in the demo | New accounts have no history | Run `npm run seed:demo` once (see §12) |
| "Your session has ended - please sign in again" | Password was reset, or someone used **Profile → Sign out of all devices** | Intended: every older login ends; sign in again |
| "That's a lot of entries in one hour" | More than 60 logs in an hour from one account | Intended anti-spam; wait a little |
| "CarbonClock is reconnecting to its database" (503) | Atlas briefly unreachable (deploy, network) | Wait a few seconds; the app retries by itself. If it persists, check Atlas → Network Access |
| A Time Bank exchange earned no points: "One phone didn't identify itself" | One phone sent no install id (very old app version or a script) | Credits still moved; update/refresh the app on both phones |
| The API restarted by itself in the logs (`uncaughtException`) | A rare unexpected error | Intended: the server exits cleanly and Render restarts it in seconds; read the logged error |
| "Join online session" opens Jitsi and asks someone to sign in | The free public meet.jit.si needs the first person in the room to sign in once (Google/GitHub) | Sign in, or set `MEETING_BASE_URL` to your own Jitsi / 8x8 JaaS (see `API_INTEGRATIONS.md`) |
| A help request disappeared from the board | Its deadline passed untaken (it expires), or someone took it | Expected; the asker can post it again |
| "Someone else already took this one" | Another friend tapped "I can help" first | Expected: first-come-first-serve, exactly one helper |

Logs: Render → service → **Logs**. Browser: press **F12 → Console / Network**.

---

## 9. Free-tier reality check (read before the panel)

- **Render free web services sleep after 15 minutes of no traffic** and take about a minute to wake. A panel member's first click would hang.
- **Fix for demo days:** use **UptimeRobot** (free) → add two HTTP monitors, interval 5 min:
  `API_URL/api/v1/health` and `ENGINE_URL/health`. This keeps both awake.
- Render gives each workspace **750 free instance-hours a month** (render.com/docs/free, checked 29 Nov 2026). Two services kept awake 24/7 use ~48 h a day, so the allowance lasts about **15 days**; when it runs out, free services are suspended until the next month. **Turn the monitors on only around demo days**, or upgrade the two services for that period.
- The engine now **saves what it has learned** to the database every ~2 minutes and on shutdown, and restores it on start, so sleeping/restarting no longer resets personalisation.
- Before the panel, **open the site yourself 2–3 minutes early** so everything is warm.

---

## 10. Updating the live site later

`git add . && git commit -m "change" && git push` → Render and Vercel **redeploy automatically**. Roll back from each dashboard (**Deployments → … → Redeploy/Rollback**).

---

## 11. Running the tests (before every deploy)

```powershell
# Backend  (no database needed)            →  90 fast tests
cd Backend ;  npm install ;  npm test

# Backend integration  (real MongoDB, in memory; first run downloads ~100 MB)
npm run test:integration
#   ...or against any MongoDB you already have (the DB is DROPPED first - use a test DB!):
#   $env:TEST_MONGO_URI="mongodb://127.0.0.1:27017/cc_test"; npm run test:integration

# Frontend
cd ..\Frontend ;  npm install ;  npm test

# Recommendation engine
cd ..\engine ;  pip install -r requirements-dev.txt ;  python -m pytest -q
```

---

## 12. Demo-day checklist

**Fill the demo with realistic history (once, ~10 s):**
```powershell
cd Backend
$env:DEMO_PASSWORD="Pick-A-Strong-Pass1!" ; npm run seed:demo
# Creates asha.demo@ / ravi.demo@ / meena.demo@carbonclock.in (verified, one circle,
# ~10 weeks of Punjab / Tamil Nadu / West Bengal style activity + listings).
# Safe to re-run; touches only those three accounts; refuses on production without --yes.
```

**Demo data never mixes with real data.** The seed runs only when you type the command above (nothing in the server imports it). The demo accounts are flagged `isDemo`: your own dashboard and circle charts read only your records, and admin analytics leave every demo account and its data out. **On the production database, the simplest rule is: don't seed.** If you seed for the presentation, clean up afterwards:
```powershell
npm run seed:demo -- --remove   # deletes the 3 demo accounts and everything they own; real data untouched
```

- [ ] UptimeRobot monitors on; site opened 3 minutes early
- [ ] Two demo accounts already verified, in one circle, with some history (so charts aren't empty)
- [ ] Browser zoom 100–110 %, tabs closed, notifications off
- [ ] A phone with the live URL ready (shows it's real, not localhost)
- [ ] `PANEL_PRESENTATION.md` open on a second screen
- [ ] Backup: the same app running locally (`SETUP.md`) in case the venue Wi-Fi is bad

---

## 13. Launch tests (what was run before hand-over, 28 Nov 2026; re-run 29 Nov after the QA round, see VERIFICATION_AND_CHANGES.md §AB)

Unit (Node 83, React 56, Python 175) → integration 63 (+2 that need real MongoDB) → system 15/15 → Time Bank fraud & fairness 27/27 → performance 13/13 → page load on throttled 4G 7/7 → load (600 live AI calls) → chaos (engine killed mid-load, 240/240 answered) → UAT 17/17 → beta/fuzz 2/2 → security 32/32 → contrast 0 failures → production boot (refuses without secrets, health OK, security headers, graceful SIGTERM) → `npm audit` 0 production vulnerabilities → secrets scan clean. Scripts: `e2e/` (see its README).
