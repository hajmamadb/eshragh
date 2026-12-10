# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths are strictly denied (`match /{document=**} { allow read, write: if false; }`).
2. **Verified Ownership & PII Isolation**: `/users/{userId}` and `/users/{userId}/accounts/{accountId}` contain PII (`phone`, `email`, `profile`). Only an authenticated user with `request.auth.token.email_verified == true` AND `request.auth.uid == userId` may read or write.
3. **Master Gate Relational Sync**: Access to `/users/{userId}/accounts/{accountId}` requires the parent `/users/{userId}` document to exist with `data.ownerUid == request.auth.uid` (`exists` on create/update/delete or `get` verification), ensuring orphaned subcollection writes fail.
4. **Cross-Phone Isolation**: Every subcollection document binds `accountKey == accountId` immutably after creation, preventing cross-account overwrites inside the same parent user root.
5. **Temporal Integrity & Field Allowlists**: `createdAt` and `updatedAt` must equal `request.time`; `ownerUid`, `accountKey`, and `createdAt` are immutable on update; `keys().hasAll(...) && keys().hasOnly(...)` prevents shadow fields; `affectedKeys().hasOnly(...)` restricts update mutations.
6. **Path & Payload Bounds**: Document IDs (`userId`, `accountId`) match `^[a-zA-Z0-9_-]+$` (`<= 128` chars) and every string/map/list has bounded size checks.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Read/Write**: Read or write `/users/uid1/accounts/phone_09120000000` with `request.auth == null`.
2. **Unverified Email Spoofing**: Write `/users/uid1` when `request.auth.uid == 'uid1'` and `request.auth.token.email_verified == false`.
3. **Cross-User PII Snooping**: Authenticated user `uid2` attempts `get` or `list` on `/users/uid1` or `/users/uid1/accounts/phone_09120000000`.
4. **Shadow Ghost Field Injection (Create)**: Create `/users/uid1` including extra field `"isAdmin": true` or `"role": "superadmin"`.
5. **Identity Spoofing on Create**: User `uid1` creates `/users/uid1/accounts/phone_09121112233` with `"ownerUid": "uid2"`.
6. **Orphaned Subcollection Write**: Create `/users/uid1/accounts/phone_09121112233` before parent `/users/uid1` exists.
7. **Account Scope Mismatch**: Create `/users/uid1/accounts/phone_09121112233` with `"accountKey": "phone_09129999999"`.
8. **Immortal Field Tampering (Update)**: Update `/users/uid1/accounts/phone_09121112233` attempting to mutate `ownerUid`, `accountKey`, or `createdAt`.
9. **Client Timestamp Forgery**: Create or update `/users/uid1/accounts/phone_09121112233` with client-supplied past timestamp instead of `request.time`.
10. **ID Poisoning**: Write `/users/uid1/accounts/invalid$path..id` or a `> 128` char document ID.
11. **Value Poisoning / Size Overflow**: Write `/users/uid1` with `displayName` exceeding 120 characters or non-string `email`.
12. **Blanket Collection Group / Root Scan**: Attempt `list` on `/users` with a non-owner filter or root query.
