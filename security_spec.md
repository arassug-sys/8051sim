# Security Specification — 8051 LabSim Firestore Rules

## 1. Data Invariants
1. A user workspace document `/users/{userId}` can only be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId`.
2. An assembly program `/users/{userId}/programs/{programId}` cannot exist without a valid parent `/users/{userId}` document (`exists(...)`).
3. Every `AssemblyProgram` write must enforce `ownerId == request.auth.uid`, valid `id`/`filename`/`labId` regexes, strict key allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly(...)` on update), immutable `id`/`ownerId`/`createdAt`, and server timestamps (`request.time`).
4. List queries on `/users/{userId}/programs` are strictly bound to `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/user123/programs/prog1`.
2. Unverified email user attempting to create `/users/user123`.
3. Identity spoofing: User A attempting to create `/users/userB/programs/prog1` with `ownerId: "userA"`.
4. Cross-owner write: User A creating `/users/userA/programs/prog1` with `ownerId: "userB"`.
5. Ghost/shadow field injection: Adding `isAdmin: true` on `UserProfile` or `AssemblyProgram` create.
6. Ghost/shadow field on update: Updating `filename` alongside `role: "admin"`.
7. Resource poisoning ID: Document ID exceeding 128 chars or containing invalid symbols (`../etc/passwd`).
8. Oversized source payload: `source` string exceeding `32000` characters.
9. Invalid filename characters: `filename` containing spaces, slashes, or `<script>`.
10. Timestamp spoofing: Client supplying a backdated `createdAt` or `updatedAt` instead of `request.time`.
11. Immutable field mutation: Modifying `ownerId` or `createdAt` during an `update`.
12. Orphaned program write: Creating `/users/userA/programs/prog1` when `/users/userA` does not exist.
