# CarbonClock — APIs and outside services to connect before deployment

This is the complete list of outside services the app uses or can use. **Nothing here was connected with real keys by us.** Where code is needed, a ready template sits in `Backend/src/integrations/` and is switched off until you add the key, so the app runs exactly the same without it.

| # | Service | Needed for launch? | What happens without it | Where it plugs in |
|---|---|---|---|---|
| 1 | **MongoDB Atlas** (database) | **Required** | App can't start | `MONGO_URI` |
| 2 | **Resend** (email) | **Required** | New users can't receive the verification link; reset emails don't arrive. The link is printed in the server log as a stop-gap. | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CONTACT_RECEIVER_EMAIL` — already coded in `src/services/email.service.js` |
| 3 | **Hosting**: Render (API + AI engine) and Vercel (frontend) | **Required** | — | `render.yaml`, `DEPLOY.md` §4–5 |
| 4 | **Engine shared secret** (internal, not a vendor) | **Required** | AI suggestions fall back to rules/cache | `ENGINE_SHARED_SECRET` — same value on the API and the engine. **Generate a new one** (the development value was shared in chat). |
| 5 | **Meeting rooms** for online services | Works with no setup | Uses the free public Jitsi server (the first person to join signs in once with Google/GitHub) | Optional `MEETING_BASE_URL` for your own Jitsi / 8x8 JaaS. Google Meet: `googleMeet.template.js` |
| 6 | **LLM dispute summary** (Anthropic / OpenAI) | Optional | Admins read the dispute reason and evidence themselves (current behaviour) | `llmDisputeSummary.template.js` — summary for admins only, **never** decides fraud or penalties |
| 7 | **Road distance / maps** (Google Distance Matrix → Mapbox → OSRM) | Optional | Distance comes from GPS trips, typed km, or straight-line × road factor (current behaviour, no cost) | `routeDistance.template.js` — tries each provider in order, then falls back to today's method |
| 8 | **Avatar storage** (Cloudinary / S3) | Recommended for a long-running site | Profile photos are lost when the free host redeploys | `avatarStorage.template.js` |
| 9 | **Uptime monitor** (UptimeRobot, free) | Recommended for demo day | Free Render services sleep after ~15 min; the first click waits 30–60 s | Ping `/api/v1/health` every 5 min — `DEPLOY.md` §9 |

Services the app deliberately does **not** need:
- **OCR**: bills and tickets are read on the phone (Tesseract compiled to WebAssembly, files served from our own site). No OCR API, no upload of photos.
- **GPS / maps for trips**: the phone's own location; distance and speed are recomputed on our server.
- **Live grid-carbon API**: none exists for India; we use CEA's official annual factor (v22.0, 675 g/kWh).
- **Payments**: credits are time, not money (future: an agency such as BEE, per the design board).

---

## 1. MongoDB Atlas
1. Use **two Atlas projects**: `CarbonClock-Dev` (laptop, user `cc_dev`, database `carbonclock_dev`) and `CarbonClock-Prod` (live, user `cc_prod`, database `carbonclock`). In each: create a free M0 cluster → *Database Access*: add a user with a strong password → *Network Access*: allow `0.0.0.0/0` (Render's IPs change).
2. Copy the connection string into `MONGO_URI`: the Dev string in `Backend/.env`, the Prod string only in Render.
3. Indexes are created automatically on first start.

## 2. Resend (email)
1. Sign up at resend.com → *API Keys* → create a key → `RESEND_API_KEY`.
2. For real users, verify a domain you own (*Domains*) and set `RESEND_FROM_EMAIL=CarbonClock <no-reply@yourdomain>`. Without a domain, Resend only delivers to your own sign-up address.
3. Set `CONTACT_RECEIVER_EMAIL` to the inbox that should receive the contact form.
4. Test: sign up with a real address and check the link arrives (also check spam).

## 3–4. Hosting and secrets
Follow `DEPLOY.md`. Generate every secret fresh, for example with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`:
`JWT_SECRET`, `ENGINE_SHARED_SECRET` (identical on API and engine), `PROOF_SECRET`, `DEVICE_SECRET`. Set `NODE_ENV=production`, `FRONTEND_URL`, `CLIENT_URL`, `BACKEND_URL`, `ADMIN_EMAILS`.

## 5. Meeting rooms (online tutoring / digital help)
- Default: nothing to do. When a helper accepts an online service, both people see **Join online session** in *My exchanges*. The room name is long and random, and only the two people see it.
- They still read out the rotating start and end codes on the call — that is what proves the session, not the link.
- Own server: set `MEETING_BASE_URL=https://meet.yourcollege.in`.
- Google Meet: needs a Google Cloud project, the Calendar API and a Workspace service account. Follow the steps in `googleMeet.template.js`; keep Jitsi as the fallback.

## 6. LLM dispute summary (optional)
- Set `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`; rename the template to `llmDisputeSummary.js`; call `summariseDispute(txn)` where the Dispute desk loads disputes.
- Privacy: the template sends only the category, hours, evidence flags and the dispute text — no names, emails or phone numbers.
- Why it only *summarises*: a free-text reason is easy to game, model answers vary between runs, and a penalty must be explainable. The decision stays with the evidence (QR scans, GPS, measured time) and an admin.

## 7. Road distance (optional)
- Add any of `GOOGLE_MAPS_API_KEY` (Distance Matrix), `MAPBOX_TOKEN` (Directions) or `OSRM_URL` (your own OSRM server); rename the template; call it inside `resolveDistance()` before the existing fallback.
- Keep all existing limits (2,000 km per entry, per-mode daily caps). Google and Mapbox bill per request after the free tier — set a budget alert.
- The public OSM servers (Nominatim/OSRM demo) are for testing only.

## 8. Avatar storage (recommended)
- Cloudinary: set `CLOUDINARY_URL`, `npm i cloudinary`, follow `avatarStorage.template.js`. The upload safety check (real image bytes only) stays in place.

## Switching an API on without disturbing the live site
1. Get **two keys** where the provider allows it (Google, Mapbox, Cloudinary, Anthropic/OpenAI): one for the laptop, one for production, so local tests never spend the live quota.
2. On the laptop: put the laptop key in `Backend/.env`, rename the template (`x.template.js` → `x.js`), wire the one call named in its header, restart `npm start` and try it at `http://localhost:5173`.
3. Run `npm test` (Backend and Frontend) and add a test for the new call under `Backend/tests`.
4. Commit and push. Wait for three green ticks in GitHub Actions; a red cross means the live site stays on the previous version.
5. Render → `carbonclock-api` → **Environment** → add the variable with the **production** key → **Save, rebuild and deploy**. Add it before or with the code: every template falls back safely when its key is missing.
6. A real key never goes in `.env.example`, in code, or in a chat.

## Before you deploy — checklist
- [ ] Atlas URI works (`/api/v1/health` shows `db: connected`)
- [ ] Resend key set; a real sign-up receives the verification email
- [ ] All secrets generated fresh; `ENGINE_SHARED_SECRET` identical on API and engine
- [ ] `ADMIN_EMAILS` set to your verified admin address(es)
- [ ] Optional services decided (5–8); unused ones left empty — the app does not need them
- [ ] UptimeRobot pinging `/api/v1/health` on demo day
