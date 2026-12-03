# Security Specification — Automotive Launcher Cloud Profile Sync

## 1. Data Invariants
1. **Strict Ownership**: A `LauncherProfile` document at `/profiles/{userId}` can only be read (`get`), created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId` and `incoming.uid == request.auth.uid`.
2. **No Enumeration**: Collection-level `list` queries on `/profiles` are completely disabled (`allow list: if false`) to prevent user enumeration or cross-profile scraping.
3. **Immutable Identity & Origin**: `uid` and `createdAt` cannot be modified after document creation.
4. **Server-Enforced Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time`.
5. **Bounded Payload & Strict Keys**: No shadow/unknown fields may be injected into the document root or nested settings maps; strings and bounded arrays enforce explicit `.size()` limits; numeric settings enforce hardware-safe ranges.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read/Write**: Reading or writing `/profiles/userA` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Cross-User Access**: `userB` attempting `get` or `update` on `/profiles/userA` -> `PERMISSION_DENIED`.
3. **Collection Scraping (`list`)**: Authenticated user listing `/profiles` -> `PERMISSION_DENIED`.
4. **UID Spoofing on Create**: `userA` creating `/profiles/userA` with `uid: "userB"` -> `PERMISSION_DENIED`.
5. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting `create` or `update` -> `PERMISSION_DENIED`.
6. **Shadow Root Field**: Creating or updating `/profiles/userA` with an extra field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Shadow Nested Map Field**: Injecting `injectedField: "x"` inside `themeSettings` -> `PERMISSION_DENIED`.
8. **Immutable `createdAt` Tampering**: Updating `createdAt` to a new timestamp -> `PERMISSION_DENIED`.
9. **Client-Spoofed `updatedAt`**: Passing a client `Timestamp` instead of `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Attempting to access `/profiles/invalid$id..` with non-alphanumeric chars or >128 chars -> `PERMISSION_DENIED`.
11. **Unbounded Array / Denial-of-Wallet**: Passing 50 items in `launcherLayout.homeWidgets` (max 6) or `eqBands` length != 5 -> `PERMISSION_DENIED`.
12. **Out-of-Range Numeric Poisoning**: Setting `audioSettings.volume: 9999` or `vehicleSettings.climateTempLeft: 120` -> `PERMISSION_DENIED`.

## 3. Verification Runner
See `firestore.rules.test.ts` for the structured test matrix validating all 12 Dirty Dozen payloads against the hardened ruleset.
