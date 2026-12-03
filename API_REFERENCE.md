# CarbonClock — Every outside service and API, in one place

*Checked 2 Dec 2026. Free-tier limits change; the links at the end are where to check them.*

## 1. Project status

All major milestones are complete and connected:

- **Carbon tracking:** five areas (transport, food with 180 regional dishes, electricity, cooking fuel, appliances), Indian emission factors, manual entry, one-tap quick log, GPS trips, ticket reading on the phone, dashboards and trends.
- **Automation:** AI tips from the LinUCB engine with a rule-based fallback, automatic points, streaks, challenges and badges, time-outs that close or dispute stalled exchanges, and the carbon record created automatically from a completed exchange.
- **Time banking:** listings, requests, held credits (escrow), QR start/end proof with location and device checks, confirmation, cancel and dispute rules, help requests, the credit statement, and admin Dispute and Risk desks.
- **Linking:** a completed exchange (ride share, shared errand, repair, help) writes a carbon record to both people's dashboards and feeds points and leaderboards.
- **Security and abuse:** 25 QA findings, 24 fixed with tests, 1 stated limitation (a faked GPS trace).

**What remains is setup, not building:** create the accounts below, paste their keys into Render and Vercel, deploy, seed the demo data the evening before, and rehearse. The four optional API templates are built and wait for keys only if you want them.

## 2. What needs no outside service at all

These run inside the browser or inside our own code: no account, no key, no cost.

| Feature | How it works |
|---|---|
| QR codes (showing) | `qrcode` library in the website |
| QR scanner | The browser's built-in `BarcodeDetector`, with the `jsqr` library as fallback |
| Ticket / bill reading (OCR) | `tesseract.js` running on the phone; the image is never uploaded |
| Location for proof and GPS trips | The browser's built-in geolocation |
| Installable phone app (PWA) | Our own manifest and service worker |
| Passwords and sign-in tokens | `bcryptjs` and `jsonwebtoken` inside our API |
| Emission factors and calculations | Our own tables (`SCIENTIFIC_BASIS.md`) |
| AI recommendation engine | Our own Python LinUCB engine, hosted on Render with the API |
| Online-session video rooms | Public Jitsi rooms (`meet.jit.si`), free, no key |

## 3. Required services (all free)

| Service | What it does | Free plan | Get it | Variables to set |
|---|---|---|---|---|
| **GitHub** | Holds the code, runs the tests (CI) and triggers deploys | Free for private repositories | github.com → sign up → New repository (private) | none |
| **MongoDB Atlas** | The database. Make two projects: `CarbonClock-Dev` (laptop) and `CarbonClock-Prod` (live) | M0 cluster: 512 MB, one free cluster per project | mongodb.com/atlas → New Project → Create → Free → Mumbai → database user → Network Access → Connect → Drivers | `MONGO_URI` (Render; Dev string in `Backend/.env`) |
| **Render** | Runs the API and the AI engine | Free web services; they sleep after 15 min idle; 750 instance-hours a month | render.com → sign up with GitHub → New → Blueprint → pick the repo | everything in the Phase D table of the Deployment Guide |
| **Vercel** | Serves the website | Hobby plan, free | vercel.com → sign up with GitHub → Add New → Project → root `Frontend` | `VITE_API_URL` |
| **Resend** | Sign-up verification, password reset and contact emails | 3,000 emails a month, 100 a day; until you verify a domain it only delivers to your own address | resend.com → sign up → API Keys → Create | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CONTACT_RECEIVER_EMAIL` |

**Secrets you generate yourself** (no account; run `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` once per value, new for production):
`JWT_SECRET` (Render can generate it), `ENGINE_SHARED_SECRET` (same value on api and engine; rotate the one shared during development), `PROOF_SECRET`, `DEVICE_SECRET`, and `DEMO_PASSWORD` (your choice, 10+ characters).

**Addresses you copy after the first deploy:** `BACKEND_URL`, `RECOMMENDATION_ENGINE_URL`, `NODE_BACKEND_URL`, `CLIENT_URL`, `FRONTEND_URL`, plus `ADMIN_EMAILS` (your email).

## 4. Optional services

| Service | Template / setting | What it adds | Free? | Get it | Variables |
|---|---|---|---|---|---|
| **UptimeRobot** | none (dashboard only) | Pings the API every 5 min so it never sleeps during the demo | Yes: 50 monitors, 5-minute checks | uptimerobot.com → Add monitor → HTTP(s) → `API_URL/api/v1/health` | none |
| **Your own domain** | Resend + Vercel settings | Emails reach anyone; a nicer address | Not free: a few hundred rupees a year, depending on the registrar | Any registrar → add the DNS records Resend and Vercel show | `RESEND_FROM_EMAIL` |
| **Cloudinary** | `avatarStorage.template.js` | Profile photos survive redeploys | Yes: free plan, no card; usage measured in credits (1 credit = 1 GB storage, 1 GB bandwidth or 1,000 transformations) | cloudinary.com → sign up → Dashboard → copy the API environment variable | `CLOUDINARY_URL` |
| **Google Maps Platform** | `routeDistance.template.js` | Road distance between typed places | Free monthly allowance: 10,000 route and 10,000 geocoding calls; needs a Google Cloud billing account | console.cloud.google.com → new project → enable Routes API and Geocoding API → Credentials → API key (restrict it) | `GOOGLE_MAPS_API_KEY` |
| **Mapbox** (alternative to Google) | `routeDistance.template.js` | Same, road distance | Free monthly allowance; see Mapbox's pricing page for the current numbers | account.mapbox.com → Tokens → default public token | `MAPBOX_TOKEN` |
| **OSRM** (alternative, no key) | `routeDistance.template.js` | Same, from open-source routing | Free if you host it; the public demo server is not for production | project-osrm.org | `OSRM_URL` |
| **Anthropic or OpenAI** | `llmDisputeSummary.template.js` | Two-line neutral summary of a dispute for the admin | **Not free:** pay per use, a fraction of a rupee per summary | console.anthropic.com or platform.openai.com → API keys | `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` (`LLM_BASE_URL` optional) |
| **Google Meet** | `googleMeet.template.js` | Meet links instead of Jitsi rooms | Calendar API is free, but creating Meet links from a server needs a Google Workspace account | Google Cloud → enable Calendar API → service account → JSON key | `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_MEET_HOST_EMAIL` |
| **Own Jitsi / 8x8 server** | setting only, no template | Your own video-room address | Jitsi self-hosted is free; 8x8 JaaS has a free tier | jitsi.org or jaas.8x8.vc | `MEETING_BASE_URL` |

**For the demo on 5 December you need none of the optional services except UptimeRobot.** Everything optional already has a working free fallback.

## 5. How to switch an optional API on (same for every template)

1. Get two keys where the provider allows it: one for your laptop, one for production.
2. Laptop first: put the key in `Backend/.env`, rename the template (`x.template.js` → `x.js`), wire the one call its header names, restart `npm start`, try it at `http://localhost:5173`.
3. Run `npm test` in `Backend` and `Frontend`.
4. Commit and push; wait for three green ticks in GitHub Actions.
5. Render → `carbonclock-api` → Environment → add the production key → Save, rebuild and deploy.
6. Never put a real key in `.env.example`, in code, or in a chat.

Full per-template steps: `API_INTEGRATIONS.md` and the header of each template file in `Backend/src/integrations/`.

## Sources (opened 29 Nov and 2 Dec 2026)

[Render free plan](https://render.com/docs/free) · [MongoDB Atlas free cluster](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Resend pricing](https://www.resend.com/docs/knowledge-base/what-is-resend-pricing) · [Resend test domain](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [UptimeRobot pricing](https://uptimerobot.com/pricing/) · [Google Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/pricing?hl=en_US) · [Cloudinary free plan](https://cloudinary.com/documentation/developer_onboarding_faq_free_plan) · [Cloudinary credits](https://cloudinary.com/documentation/developer_onboarding_faq_credits.md) · [Mapbox pricing guide](https://docs.mapbox.com/accounts/guides/pricing/)
