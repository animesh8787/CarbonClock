# CarbonClock — start here (final package, 2 Dec 2026)

Read these in order:

| # | File | Use it for |
|---|---|---|
| 1 | `guides/1 - Deployment Guide (VS Code to live site).pdf` | Every step from opening this folder in VS Code to the live site: accounts, laptop run, GitHub, Render, Vercel, email, live checklist |
| 2 | `guides/2 - Panel Demo Script and Q&A.pdf` | What to show the panel, in order, with the demo logins, what to do if something fails, and 36 likely questions with answers |
| 3 | `guides/3 - API Reference (every service, free or not).md` | Every outside service: required or optional, free or not, how to get each key, which variable it goes in |
| 4 | `SETUP.md` | Running it on your laptop (detailed) |
| 5 | `DEPLOY.md` | Deployment (detailed text version of guide 1) |
| 6 | `API_INTEGRATIONS.md` | Switching on each optional API template |
| 7 | `PANEL_DEFENCE.md` | Longer answers for the viva |
| 8 | `VERIFICATION_AND_CHANGES.md` | Every change and test result; section AB is the QA round |
| 9 | `SCIENTIFIC_BASIS.md` | Emission factors and their sources (for the report) |

`PROJECT_STATUS_AND_GAPS.md` and `PANEL_PRESENTATION.md` are from 28 Nov; where they differ, guides 1–3 and section AB are the latest.

The code: `Backend/` (API), `Frontend/` (website), `engine/` (AI engine), `e2e/` and `ui_tools/` (browser test suites), `render.yaml` (Render blueprint), `.github/` (CI).

**Never commit or share:** any `.env` file, your Atlas passwords, or API keys. Generate fresh production secrets; rotate the development `ENGINE_SHARED_SECRET`.
