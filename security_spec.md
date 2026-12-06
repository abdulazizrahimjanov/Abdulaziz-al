# ABDULAZIZ AI — Security Specification & Payload TDD

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document under `/users/{uid}/...` is readable and writable only by the authenticated owner whose `request.auth.uid == uid` and whose email is verified (`request.auth.token.email_verified == true` for writes).
2. **No Self-Assigned Privileges**: A user cannot create `/users/{uid}` with `role != 'user'` or mutate `role` during updates.
3. **Credential Isolation**: `/users/{uid}/aiCredentials/{connectionId}` is completely unreadable and unwritable by all client SDK requests (`allow read, write: if false;`). Only Cloud Functions / Admin SDK accesses encrypted token envelopes.
4. **Master Gate on Subcollections**: Messages under `/users/{uid}/conversations/{conversationId}/messages/{messageId}` require the parent conversation document to exist and belong to `request.auth.uid`.
5. **Immutable Audit & Usage Ledgers**: `usage` records and `messages` cannot be tampered with via client `update`. `actionLogs` transitions lock once reaching terminal states (`executed`, `rejected`, `stopped`).
6. **Temporal & Volumetric Integrity**: All `createdAt`/`updatedAt` timestamps must equal `request.time`. All IDs match `^[a-zA-Z0-9_-]{1,128}$` and all strings/arrays enforce strict `.size()` bounds.

## 2. The "Dirty Dozen" Malicious Payloads
1. **Privilege Escalation**: Create `/users/alice` with `{ role: "admin" }` -> MUST DENY.
2. **Cross-Tenant Read**: User `bob` calls `get(/users/alice/conversations/c1)` -> MUST DENY.
3. **Credential Scraping**: User `alice` queries `/users/alice/aiCredentials` -> MUST DENY.
4. **Unverified Email Spoof**: User with `email_verified: false` creates `/users/alice/memories/m1` -> MUST DENY.
5. **Ghost / Shadow Field**: User `alice` creates `/users/alice/aiConnections/c1` with extra `rawApiKey: "sk-123"` -> MUST DENY.
6. **ID Poisoning**: User `alice` writes `/users/alice/memories/${"A".repeat(300)}` -> MUST DENY.
7. **Orphaned Message**: User `alice` creates message under non-existent `/users/alice/conversations/ghost_conv/messages/m1` -> MUST DENY.
8. **Timestamp Forgery**: User `alice` creates memory with backdated `createdAt` (`!= request.time`) -> MUST DENY.
9. **Array Exhaustion**: User `alice` creates `aiConnections/c1` with `selectedModels` of length 50 (> 20 max) -> MUST DENY.
10. **Immutable Field Tampering**: User `alice` updates `/users/alice/usage/u1` to set `totalTokens: 0` -> MUST DENY.
11. **Terminal State Bypass**: User `alice` updates `actionLogs/a1` from `status: "executed"` back to `"pending"` -> MUST DENY.
12. **Blanket User Enumeration**: User `bob` calls `list(/users)` -> MUST DENY.
