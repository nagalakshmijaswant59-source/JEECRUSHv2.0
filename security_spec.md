# JEECRUSH 2.0 Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths return `PERMISSION_DENIED`.
2. **Verified Identity**: Every read and write on user data requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
3. **PII Isolation**: `/users/{userId}` holds email/profile and is readable/writable ONLY by `userId`. Cross-user `get` or `list` is strictly denied.
4. **Master Gate Relational Sync**: Subcollections (`tasks`, `notes`, `aiHistory`, `progress`) verify `exists(/databases/$(database)/documents/users/$(userId))` and `ownerId == request.auth.uid`.
5. **Strict Key & Size Enforcement**: Every create enforces `keys().hasAll(...) && keys().hasOnly(...)`; every update validates via `isValid[Entity](incoming())`, `affectedKeys().hasOnly(...)`, immutable `ownerId`/`uid`/`createdAt`, and server `request.time` timestamps.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B attempts `get(/users/userA)` -> Denied (`uid != userId`).
2. **Unverified Email Write**: Auth token with `email_verified: false` writes `/users/userA` -> Denied.
3. **Shadow Field Injection on Profile**: Create `/users/userA` with extra `{ isAdmin: true }` -> Denied (`hasOnly`).
4. **Owner Spoofing on StudyTask**: User A creates `/users/userA/tasks/t1` with `{ ownerId: "userB" }` -> Denied.
5. **Orphaned Task Write**: Create `/users/userA/tasks/t1` when parent `/users/userA` does not exist -> Denied (`exists` Master Gate).
6. **ID Poisoning**: Write to `/users/userA/tasks/bad$id!!with..invalid` -> Denied (`isValidId`).
7. **Denial of Wallet Oversized String**: Task with `title` > 180 chars or Note > 1200 chars -> Denied (`.size()`).
8. **Enum Poisoning**: Task with `priority: "critical"` or `subject: "bio"` -> Denied (enum allowlist).
9. **Client Timestamp Forgery**: Create task with `createdAt` != `request.time` -> Denied.
10. **Immutable Field Mutation**: Update task changing `ownerId` or `createdAt` -> Denied.
11. **Value Poisoning on Update**: Update task `completed` with string `"true"` instead of boolean -> Denied (`isValidStudyTask`).
12. **Blanket Collection Scrape**: List `/users` or list `/users/userA/tasks` as User B -> Denied (`allow list` enforces `request.auth.uid == userId && resource.data.ownerId == request.auth.uid`).
