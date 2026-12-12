# Perch Security Specification (Firestore Rules TDD)

## 1. Data Invariants

1. Every user document and subcollection document under `/users/{uid}` is strictly private to the authenticated owner whose `request.auth.uid == uid` and `request.auth.token.email_verified == true`.
2. Cross-user `get`, `list`, `create`, `update`, and `delete` operations are unconditionally denied.
3. Unauthenticated reads and writes are unconditionally denied across the entire database.
4. Every subcollection document must include `ownerUid == request.auth.uid`, valid document ID (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update), bounded string sizes, immutable `ownerUid` and `createdAt`, and server-enforced timestamps (`request.time`).
5. Collections defined under `/users/{uid}`: `profile`, `cvs`, `jobs`, `matches`, `applications`, `interviews`, `roadmaps`, `memory`.
6. **Profile & CV invariants:**
   - `/users/{uid}/profile/main`: `targetRoles` has 1 to 3 strings; optional `expectedSalaryPkr` is a number in `[0, 10000000]`; `experienceLevel` and `preferredLanguage` are strict enums.
   - `/users/{uid}/cvs/{cvId}`: raw PDF binaries are never stored in Firestore; only user-confirmed structured `parsed` metadata (under 200 KB) is stored, with `source in ['upload', 'manual']` and `status in ['draft', 'active', 'archived']`.
7. **Jobs & Matches invariants (Phase 3):**
   - `/users/{uid}/jobs/{jobId}`: `source in ['pasted', 'sample', 'manual']`, optional `sourceUrl` (max 500, `^https?://`), `rawText` (1 to 8,000 chars), strict `parsed` map with bounded fields (`title <= 160`, `requiredSkills <= 30`, `niceToHaveSkills <= 30`, `applyUrl` `http(s)` only), optional `scamRiskLevel in ['low', 'medium', 'high']`, optional `scamCheckedAt` timestamp, and optional bounded `scamReport` map. `source`, `ownerUid`, and `createdAt` are immutable after create.
   - `/users/{uid}/matches/{matchId}`: must reference an existing or batch-created job (`existsAfter(.../jobs/{jobId})`), numeric `score` in `[0, 100]`, bounded `components` map (all values `[0, 1]`), bounded lists (`matchedSkills <= 30`, `missingSkills <= 30`, `niceToHaveMatched <= 30`, `reasons <= 6`, `suggestions <= 5`), `levelFit` in `[0, 1]`, `unverifiedCompanyNote` boolean, and server-enforced `computedAt == request.time`.

8. **Interviews & Scorecard invariants:**
   - `/users/{uid}/interviews/{interviewId}`: optional `jobId` (valid ID), `jobTitle` (`1..160`), `company` (`1..120`), `language in ['en', 'ur', 'roman_ur', 'mixed']`, `mode in ['voice', 'text']`, `status in ['completed', 'ended_early']`, `transcript` (list `<= 60` entries; each entry `rawText <= 700`, `text <= 700`, speaker/timestamps/log fields), `durationSeconds` (`0..600`), strict `stats` allowlist (`genderWarnings`, `scriptWarnings`, `interruptions`, `medianReplyLatencySeconds`), server-enforced `createdAt == request.time` and `endedAt == request.time` on create, immutable `ownerUid` and `createdAt`, owner-only read/list/delete.
   - **Write-once scorecard:** `scorecard` is forbidden on `create` (`!('scorecard' in incoming())`) and may be attached **at most once** by the owner (`!('scorecard' in existing())`, `affectedKeys().hasOnly(['scorecard'])`, `endedAt == existing().endedAt`). Requires strict keys (`status == 'ok'`, `overall` `0..100`, `categories` length `5` with fixed IDs & `0..5` scores & comments `<= 160`, `strengths` `1..3` strings `<= 200`, `weakAnswers` `<= 3` items with `questionIndex` `1..8`, `quote <= 700`, `whyWeak <= 240`, `strongerAnswer <= 700`, `practiceNext` length `3` strings `<= 200`, `model <= 80`, `generatedAt <= 64`). Once written, `scorecard` cannot be overwritten or removed.

### Known Firestore Rules Limitation (List Element Validation)

Firestore Security Rules do not support loops (`for`, `map`, `filter`, or `all`) over arbitrary list elements. Consequently:
- `firestore.rules` strictly enforces **list size caps** (`targetRoles <= 3`, `education <= 10`, `experience <= 15`, `projects <= 15`, `skills <= 40`, `languages <= 15`, `certifications <= 20`, `warnings <= 10`, `requiredSkills <= 30`, `niceToHaveSkills <= 30`, `matchedSkills <= 30`, `missingSkills <= 30`, `reasons <= 6`, `suggestions <= 5`, `ruleFlags <= 12`, `redFlags <= 12`, `safeSigns <= 12`, `advice <= 6`, `transcript <= 60`, `scorecard.categories == 5`, `scorecard.strengths <= 3`, `scorecard.weakAnswers <= 3`, `scorecard.practiceNext == 3`) and **first-element type/size checks** (including `transcript[0].rawText <= 700` and `scorecard.categories[0]` / `scorecard.weakAnswers[0]`).
- Per-item object shapes, inner string lengths (e.g., `highlight <= 300`, `summary <= 1000`, `skill <= 60`, `reason <= 280`, `transcript[*].text <= 700`, `weakAnswers[*].quote <= 700`), weighted `overall` math, verbatim quote matching, CNIC/sensitive-ID scrubbing, email/URL sanitization, and total payload size (`< 200 KB`) are enforced in server sanitizers (`shared/cv.ts`, `src/shared/jobs.ts`, `src/shared/interview.ts`, `src/shared/scorecard.ts`) and client write validators (`src/lib/collections.ts`).

## 2. Adversarial Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated read on `/users/userA`.
2. Cross-user read on `/users/userB`, `/users/userB/jobs/j1`, `/users/userB/matches/j1`, or `/users/userB/interviews/i1` while authenticated as `userA`.
3. Cross-user list on `/users/userB/jobs`, `/users/userB/matches`, `/users/userB/cvs`, or `/users/userB/interviews` while authenticated as `userA`.
4. Unverified email user creating `/users/userA`, `/users/userA/jobs/j1`, or `/users/userA/interviews/i1`.
5. Spoofed `uid` or `ownerUid` (`ownerUid: "userB"`) inside `/users/userA/jobs/j1`, `/users/userA/matches/j1`, or `/users/userA/interviews/i1`.
6. Writing or updating `readinessScore` on `/users/userA` from the client (e.g., `readinessScore: 95` on create or update).
7. Ghost/shadow field (`isAdmin: true`, `extraField: "hack"`, or extra key inside `parsed`, `components`, `stats`, `transcript[0]`, or `scorecard`), attaching `scorecard` during interview `create`, or overwriting an existing `scorecard` on `users/userA/interviews/i1`.
8. Oversized text (`rawText` > 8,000 chars or `sourceUrl` > 500 chars on `jobs/j1`, `transcript[0].text` > 700 chars, or `scorecard.weakAnswers[0].quote` > 700 chars on `interviews/i1`) or oversized lists (`requiredSkills` with 31+ items, `reasons` with 7+ items, `transcript` with 61+ entries, `scorecard.categories` != 5).
9. Out-of-range score (`score: -1` or `score: 105`, or `levelFit: 1.5`) on `/users/userA/matches/j1`, out-of-range `durationSeconds` (> 600) on `/users/userA/interviews/i1`, or out-of-range scorecard `overall` (> 100) / category `score` (> 5).
10. Dangerous URL scheme (`sourceUrl: "javascript:alert(1)"` or `parsed.applyUrl: "data:text/html,<script>"`) on `/users/userA/jobs/j1`.
11. Orphaned match referencing a non-existent `jobId: "missing-job"` on `/users/userA/matches/m1`.
12. Forged client timestamp (`createdAt != request.time`, `updatedAt != request.time`, `endedAt != request.time`, or `computedAt != request.time`) on create or update.
13. Mutating immutable fields (`ownerUid`, `createdAt`, `source`, or `jobId`) or updating a `closed` job on `/users/userA/jobs/j1`, mutating `ownerUid`/`createdAt`/`language`/`mode` on `/users/userA/interviews/i1`, or modifying `scorecard` after it was saved.
14. Accessing an undeclared collection path `/users/userA/secret_notes/n1` or `/admin/config`.
