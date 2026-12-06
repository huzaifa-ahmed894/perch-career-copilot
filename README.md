# Perch

A calm, bilingual AI career coach for Pakistani job seekers — helping with job matching, tailored application packs, voice mock interviews (English, Urdu, Roman Urdu), and honest readiness tracking.

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Backend:** Express (`server.ts`)
- **Auth & Data:** Firebase Authentication (Google Sign-In) & Cloud Firestore (`users/{uid}` private isolation)
- **Fonts:** Plus Jakarta Sans, Inter, Noto Nastaliq Urdu

## How to Run

1. Install dependencies:
   ```bash
   npm install
   ```
2. Ensure `firebase-applet-config.json` is present in the project root and `firestore.rules` is deployed.
3. Start the development server on port `3000`:
   ```bash
   npm run dev
   ```
4. Build and type-check for production:
   ```bash
   npm run lint
   npm run build
   ```

## Phase Checklist

- [x] **Phase 1: Foundation** — Google Auth, `users/{uid}` Firestore schema & rules, responsive app shell, design tokens, light/dark modes, Urdu RTL typography, landing page, and empty workspace pages.
- [ ] **Phase 2: Profile & CV Intake** — Career profile setup and structured CV parsing.
- [ ] **Phase 3: Job Matching & Scam Check** — Role matching, unverified company notes, and Pakistani job scam detection.
- [ ] **Phase 4: Application Packs** — Tailored role notes and honest manual application tracking.
- [ ] **Phase 5: Bilingual Voice Mock Interviews** — Live interviews with Ayesha in English, Urdu, and Roman Urdu.
- [ ] **Phase 6: Readiness Scoring & Progress** — Evidence-based readiness updates and coaching memory.
