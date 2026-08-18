# Internship Radar

Cold-email outreach system for Android developer internship applications. Discovers companies with recent native Android internship postings (remote-first), lets you import your own target list from Excel, and sends personalized cold emails with your resume attached.

## Stack

- **Frontend**: React + Vite + TypeScript (`frontend/`)
- **Backend**: Node.js + Express (`backend/`), JSON-file storage in `backend/data/`
- **Email**: Nodemailer (SMTP), dry-run mode, multi-step sequences, throttled batch sending
- **Research**: ATS job boards (Greenhouse / Lever / Ashby for ~108 well-known tech companies), Internshala (India internships, category-aware), Himalayas, Remotive, RemoteOK, Jobicy, Arbeitnow, HN "Who is hiring" (free), SerpAPI Google Jobs + Tavily (API key), email resolution via Hunter.io + MX checks + Kickbox verification
- **AI personalized emails**: optional per-recipient emails written from your resume + the company's actual role, via your own LLM key (Groq / Google Gemini / Anthropic Claude / any OpenAI-compatible API) — falls back to the sequence template if AI is off or fails

## Security: access token

The whole API is protected by a bearer token so anyone with the preview URL cannot use your SMTP credentials or keys.

- The token is generated on first start, printed to the backend console, and saved to `backend/data/auth.token`.
- Paste it into the login screen (the app remembers it in your browser).
- Delete `backend/data/auth.token` and restart the backend to generate a new one.

## Getting started

```bash
npm install
npm run dev:backend    # API on :3001
npm run dev:frontend   # web app on :5173 (proxies /api to backend)
```

Or run both: `bash start.sh`

## Workflow

1. **Settings** - add SMTP credentials (e.g. Gmail app password), optional search keys (SerpAPI / Tavily / Hunter / Kickbox), optional AI key for personalized emails (Groq / Gemini / Claude / OpenAI-compatible), your resume, and the email sequence. Secrets are stored server-side and masked in the UI (`********`).
2. **Discovery** - run research to find companies with recent postings for the role you search for (not just Android). The **ATS job boards** source scans the public Greenhouse/Lever/Ashby boards of ~108 well-known tech companies (Roblox, Stripe, Duolingo, Robinhood, OpenAI, Anthropic, Ramp, Adyen, Signal, Spotify, etc.) and **matches the titles dynamically to your query** (e.g. search "data science intern" and it finds Data Scientist / ML / AI roles). The **Internshala** source maps your query to its internship categories (Android, Flutter, iOS, web, backend, ML, QA, cloud, security, ...) and returns live Indian internships with stipend, location and work-from-home flags. Free sources work without keys; enable SerpAPI/Tavily for deep-web coverage. Companies are enriched with real careers URLs via ATS probing when possible. Add results to your pipeline.
3. **Companies** - manage the pipeline manually, or import an Excel/CSV sheet and export anytime. Verified vs. guessed emails are shown separately, and selected companies can be bulk email-verified (MX + optional Kickbox).
4. **Email** - edit the multi-step sequence (placeholders like `{company}`, `{first_name}`, `{role}`), pick recipients by step due, preview, and dry-run or send live with your resume attached. With **AI personalization** enabled in Settings, each email is written fresh from your resume for the specific company/role instead of the generic template. Follow-ups send automatically after the delay window. A daily cap (default 40) and randomized jitter protect deliverability.

## Email sequence

Steps are 0-indexed on each company (`emailStep`). Step 1 is the initial email; follow-up steps only become eligible once `delayDays` have passed since the previous step was sent. Terminal statuses (`replied`, `rejected`, `skipped`) stop the sequence.

## Emails: verified vs. guessed

- **Verified** - found in the posting text or via Hunter.io (`verifiedEmails`).
- **Guessed** - synthesized as `careers@` / `hr@` / `contact@` from the company domain, validated only by MX records (`guessedEmails`). These are flagged in the UI and never auto-promoted to the real `email` field.

## Excel import format

Header names are matched flexibly, e.g.:

| Company Name | Website | Contact Email | Contact Name | Location | Remote | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Acme Corp | https://acme.com | hr@acme.com | Alice | Berlin | yes | Posted Android intern |

`Remote` accepts yes/no/true/false/1/0. `Status`, `Source`, `Domain`, `Careers URL`, `Job Title`, and `Email Step` columns are also recognized.

## Rate limits

Discovery and verification endpoints are rate-limited server-side, and batches serialize sends through a single-flight lock so double-clicks cannot double-send.
