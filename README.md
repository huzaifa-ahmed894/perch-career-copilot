# Perch

Perch is a calm, bilingual (English, Urdu, and Roman Urdu) AI interview-practice and job-fit app built for fresh graduates in Pakistan.

## Features

1. **Job Fit & Scam Check:** Upload your CV (or enter details manually), paste any job posting, inspect your deterministic skill-match score and honest skill gaps, and check messages or job ads for Pakistani recruitment scam signals.
2. **Live Voice Interview with Ayesha:** Practice an 8-question role-specific interview via live Gemini voice (with Text Mode fallback) in English, Urdu, Roman Urdu, or Mixed mode, complete with live transcripts and saved session history.
3. **Scorecard & Weak-Answer Coaching:** After finishing an interview with at least 3 substantial answers, receive an advisory practice scorecard with 5 weighted categories, strengths, verbatim weak-answer quotes, rewritten stronger answers using bracketed placeholders, and 3 concrete practice habits.

## How to Run

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (see below) and ensure `firebase-applet-config.json` is present in the project root with `firestore.rules` deployed.
3. Start the development server on port `3000`:
   ```bash
   npm run dev
   ```
4. Run tests, type-check, security rules lint, and production build:
   ```bash
   npm test
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```

## Environment Variables

Configure these server-side variables (never expose secrets in `VITE_*`):

- `GEMINI_API_KEY`: Gemini API key used strictly on the server (`/api/*` and `/ws/interview`).
- `GEMINI_TEXT_MODEL`: Primary text/extraction model (default: `gemini-3.1-flash-lite`).
- `GEMINI_FALLBACK_MODEL`: Fallback text model on `503`/`429`/timeout (default: `gemini-3.5-flash-lite`).
- `GEMINI_LIVE_MODEL`: Bidirectional Gemini Live voice model for `/ws/interview` (default: `gemini-4-live`).
- `APP_URL`: Public origin of the deployed app (used for CSP / origin configuration in production).

## Deployment

Perch runs as a single Node.js + Express service (`server.ts`) that serves the built Vite frontend (`dist/`) alongside `/api/*` and `/ws/interview`.

1. Build the client bundle:
   ```bash
   npm run build
   ```
2. Start the production server:
   ```bash
   npm start
   ```
3. In the Firebase Console under **Authentication -> Settings -> Authorized domains**, add your deployed production domain so Google Sign-In works in production.

## 3-Minute Demo Script

1. Sign in with Google and open **Home** to view the 4-step guided prep path.
2. Add or verify your CV under **Profile**, then go to **Jobs**, paste a job post, and review the deterministic match score and scam check result.
3. Go to **Interviews**, click **Quick start with a sample job** (or pick your saved job), and start a live interview with Ayesha.
4. Answer at least 3 questions, click **End & Save**, and review your **Practice score**, category breakdown, and rewritten weak answers.

## Future Work

Roadmap, Readiness and Apply Packs: future work
