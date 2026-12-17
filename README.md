# SkillBridge Live — Full-Stack Job Hunter & Direct-Apply Starter

A deployable **Web + Mobile App (PWA)**, **Node.js ATS Backend**, and **Chrome Autofill Extension** for skill-matched job discovery across **India & Global** portals with direct company career-page submission.

## Architecture

1. **`frontend/` (Deploy to Vercel or Netlify)**
   - Responsive Web + Mobile PWA (`manifest.json` + `sw.js`).
   - Connects to your live backend URL (`window.SKILLBRIDGE_API_URL` or Settings input) for live job feeds and direct ATS submissions.
2. **`backend/` (Deploy to Render or Railway)**
   - **Live Job Aggregator (`GET /api/jobs`)**: Fetches real public openings from Greenhouse company boards, Lever company boards, Remotive (global remote), and optional Adzuna India API.
   - **ATS URL Detector (`POST /api/apply/detect`)**: Parses any Greenhouse, Lever, Ashby, Workday, Naukri, or LinkedIn URL into board/job IDs.
   - **Direct Greenhouse Submission (`POST /api/apply/greenhouse`)**: Submits multipart form data (name, email, phone, resume file, LinkedIn) to a company's Greenhouse Job Board API endpoint (`https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs/{job_id}`).
   - **Direct Lever Submission (`POST /api/apply/lever`)**: Submits multipart form data to Lever's Postings API (`https://api.lever.co/v0/postings/{company}/{posting_id}`).
3. **`chrome-extension/` (Load in Chrome / Edge / Brave)**
   - Manifest V3 extension that runs inside your signed-in browser tab to auto-fill **Workday, Naukri, LinkedIn, Greenhouse, Lever, Ashby, and custom company portals** without triggering server-side bot blocks or CAPTCHAs.

---

## Quick Start (Local Development)

### 1. Run the Backend
```bash
cd backend
cp .env.example .env
npm install
npm start
# Runs on http://localhost:4000
```

### 2. Run the Frontend
Serve `frontend/` with any static server (e.g. `npx serve frontend` or VS Code Live Server) and open it in your browser. In the **Auto-Apply** tab or header, confirm the Backend API URL points to `http://localhost:4000` (or your deployed Render URL).

### 3. Load the Chrome Extension
1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `chrome-extension/` folder.
4. Click the SkillBridge icon in your toolbar, save your profile once, then open any company career application page and click **Autofill Current Page**.

---

## Deploy Live (Free Tiers)

### Backend → Render.com
1. Push this repo to GitHub.
2. On [Render](https://render.com), click **New → Web Service** (or use `backend/render.yaml`).
3. Set Root Directory to `backend`, Build Command to `npm install`, Start Command to `npm start`.
4. Add environment variables from `backend/.env.example` (set `CORS_ORIGIN` to your Vercel URL).
5. Copy your live backend URL (e.g. `https://skillbridge-api.onrender.com`).

### Frontend → Vercel
1. On [Vercel](https://vercel.com), import the repo and set Root Directory to `frontend`.
2. Deploy—Vercel serves `index.html`, `manifest.json`, and `sw.js` over HTTPS so users can install it as a mobile app on Android and iOS.
3. Set your live Render backend URL inside the app's **Profile / API Settings** (or edit `DEFAULT_API_URL` in `frontend/index.html`).

---

## Important Note on ATS API Keys & Portal Rules
- **Greenhouse & Lever**: Public job listings require no key. Direct server-side application submission on Greenhouse requires a Job Board API key (or company partner permission), and Lever requires a Lever API key (`?key=...`). When a company disables public API submission or requires CAPTCHA, use the included **Chrome Extension** to autofill and submit directly inside your browser.
- **Adzuna India (Optional)**: Register a free developer key at `developer.adzuna.com` and add `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` to `.env` to pull live India listings.
