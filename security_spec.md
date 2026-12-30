# NIOR Group Security Specification

## Data Invariants
1. Public visitors (authenticated or unauthenticated) have read-only access to `/settings/site`, `/posts`, `/rules`, and `/milestones`. No PII is stored in these collections.
2. Only the verified owner account (`ankitdangi6262@gmail.com` with `email_verified == true`) or a document in `/admins/{uid}` may create, update, or delete records in `/settings`, `/posts`, `/rules`, or `/milestones`.
3. Client SDKs can never read another user's `/admins/{uid}` record or modify `/admins`.
4. All document IDs must match `^[a-zA-Z0-9_\-]+$` and be <= 128 chars.
5. Every string field is strictly bounded by `.size()` matching `firebase-blueprint.json`.
6. Every create/update validates strict key allowlists (`hasAll` / `hasOnly` / `affectedKeys().hasOnly`) to block shadow fields.
7. `createdAt` is immutable on updates and must equal `request.time` on create; `updatedAt` must equal `request.time` on both create and update.
8. A milestone with a non-null `postId` must reference an existing `/posts/{postId}` document on create and when `postId` changes.

## Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated write to `/posts/post-1` -> DENIED (not signed in).
2. Non-admin signed-in user creates `/posts/post-99` -> DENIED (not admin).
3. Spoofed unverified admin email (`email: "ankitdangi6262@gmail.com", email_verified: false`) writes `/rules/rule-1` -> DENIED (`email_verified == true` required).
4. Admin injects shadow field `isAdmin: true` in `/posts/post-1` create -> DENIED (`hasOnly`).
5. Admin writes oversized `profession` (150 chars > 100) -> DENIED (`.size()`).
6. Admin writes invalid `icon` (`"hacker"`) -> DENIED (enum allowlist).
7. Admin creates `/posts/bad$id!` -> DENIED (`isValidId`).
8. Admin spoofs client timestamp `createdAt: "2020-01-01"` -> DENIED (`request.time`).
9. Admin alters `createdAt` during update of `/rules/rule-1` -> DENIED (`incoming().createdAt == existing().createdAt`).
10. Admin creates milestone pointing to non-existent `postId: "ghost-post"` -> DENIED (`exists(/posts/ghost-post)`).
11. Signed-in non-admin attempts to add themselves to `/admins/{uid}` -> DENIED (`allow create, update, delete: if false`).
12. Admin updates `/milestones/m-1` with non-boolean `completed: "yes"` -> DENIED (`is bool`).
