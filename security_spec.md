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

### Known Firestore Rules Limitation (List Element Validation)

Firestore Security Rules do not support loops (`for`, `map`, `filter`, or `all`) over arbitrary list elements. Consequently:
- `firestore.rules` strictly enforces **list size caps** (`targetRoles <= 3`, `education <= 10`, `experience <= 15`, `projects <= 15`, `skills <= 40`, `languages <= 15`, `certifications <= 20`, `warnings <= 10`) and **first-element type/size checks**.
- Per-item object shapes, inner string lengths (e.g., `highlight <= 300`, `summary <= 1000`), CNIC/sensitive-ID scrubbing, and total payload size (`< 200 KB`) are enforced in the server sanitizer (`shared/cv.ts` used by `POST /api/cv/parse`) and client write validator (`src/lib/collections.ts` + `shared/cv.ts`).

## 2. Adversarial Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated read on `/users/userA`.
2. Cross-user read on `/users/userB` or `/users/userB/profile/main` while authenticated as `userA`.
3. Cross-user list on `/users/userB/jobs` or `/users/userB/cvs` while authenticated as `userA`.
4. Unverified email user creating `/users/userA` or `/users/userA/profile/main`.
5. Spoofed `uid` or `ownerUid` (`ownerUid: "userB"`) inside `/users/userA/profile/main` or `/users/userA/cvs/cv1`.
6. Writing or updating `readinessScore` on `/users/userA` from the client (e.g., `readinessScore: 95` on create or update).
7. Ghost/shadow field (`isAdmin: true`, `cnic: "12345-1234567-1"`, or extra key inside `parsed`) on create/update in `profile/main` or `cvs/cv1`.
8. Oversized lists: `targetRoles` with 4+ entries on `profile/main`, or `parsed.skills` with 41+ items, `parsed.experience` with 16+ items, or `parsed.education` with 11+ items on `cvs/cv1`.
9. Out-of-bounds values: `expectedSalaryPkr: -500` or `expectedSalaryPkr: 20000000` on `profile/main`, or `parsed.summary` > 1000 chars on `cvs/cv1`.
10. Oversized ID (>128 chars) or invalid characters (`../bad`) in document path `/users/userA/cvs/{id}`.
11. Forged client timestamp (`createdAt != request.time` or `updatedAt != request.time`) on create or update.
12. Mutating immutable fields (`ownerUid`, `createdAt`, `source`, or `fileName`) during an update on `/users/userA/cvs/cv1`.
13. Accessing an undeclared collection path `/users/userA/secret_notes/n1` or `/admin/config`.
