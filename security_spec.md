# Perch Security Specification (Firestore Rules TDD)

## 1. Data Invariants

1. Every user document and subcollection document under `/users/{uid}` is strictly private to the authenticated owner whose `request.auth.uid == uid` and `request.auth.token.email_verified == true`.
2. Cross-user `get`, `list`, `create`, `update`, and `delete` operations are unconditionally denied.
3. Unauthenticated reads and writes are unconditionally denied across the entire database.
4. Every subcollection document must include `ownerUid == request.auth.uid`, valid document ID (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update), bounded string sizes, immutable `ownerUid` and `createdAt`, and server-enforced timestamps (`request.time`).
5. Collections defined under `/users/{uid}`: `profile`, `cvs`, `jobs`, `matches`, `applications`, `interviews`, `roadmaps`, `memory`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated read on `/users/userA`.
2. Cross-user read on `/users/userB` while authenticated as `userA`.
3. Cross-user list on `/users/userB/jobs` while authenticated as `userA`.
4. Unverified email user creating `/users/userA`.
5. Spoofed `uid` or `ownerUid` (`ownerUid: "userB"`) inside `/users/userA/jobs/job1`.
6. Ghost/shadow field (`isAdmin: true` or `verified: true`) on create in `/users/userA/profile/p1`.
7. Oversized ID (>128 chars) or invalid characters (`../bad`) in document path `/users/userA/cvs/{id}`.
8. Oversized string (>160 chars in job title) in `/users/userA/jobs/job1`.
9. Forged client timestamp (`createdAt` != `request.time`) on create.
10. Mutating immutable `ownerUid` or `createdAt` during an update on `/users/userA/roadmaps/r1`.
11. Updating a completed interview (`/users/userA/interviews/i1` with `status == 'completed'`) or completed roadmap.
12. Accessing an undeclared collection path `/users/userA/secret_notes/n1` or `/admin/config`.
