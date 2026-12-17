# Hezma Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Public Visibility Gate**: Unauthenticated visitors can only `get` or `list` `messages` and `replies` whose `status == 'published'`. Pending, under-review, hidden, or deleted records are never listable or readable by non-admins.
2. **No Shadow Fields**: Every document write validates `keys().hasAll(...)` and `keys().hasOnly(...)` on create, and `affectedKeys().hasOnly(...)` on update, always wrapped by the `isValid[Entity]()` blueprint helper.
3. **Path ID Poisoning Guard**: Every single-document operation enforces `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Messages use unambiguous Base62 `shortCode` IDs (`6..10` chars) matching `incoming().shortCode == messageId`.
4. **Temporal & Counter Integrity**: All `createdAt`/`updatedAt` timestamps on client writes must equal `request.time`. Public message/reply creation starts with `likesCount == 0`, `repliesCount == 0`, `reportsCount == 0`, and `isPinned == false`.
5. **Relational Sync & Atomicity**:
   - Replies require the parent message to exist (`exists()`) and have `status == 'published'`, and published replies atomically increment parent `repliesCount` by `+1` via `getAfter()`.
   - Likes atomically pair `message_likes`/`reply_likes` doc creation or deletion with `+1`/`-1` `likesCount` change via `getAfter()`.
   - Reports require target `status == 'published'`, start as `status == 'open'`, and atomically increment target `reportsCount` by `+1` (optionally transitioning target `status` to `'under_review'`).
6. **Zero PII & Admin RBAC Isolation**:
   - `reports`, `admins`, `admin_totp`, `admin_audit_logs`, and `banned_hashes` lists are strictly forbidden to non-admins.
   - `isAdmin()` requires `request.auth != null && request.auth.token.email_verified == true` AND either the bootstrapped verified owner email (`zeode8363@gmail.com`) or existence in `/admins/$(request.auth.uid)`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Ghost Field Injection on Message Create**: Adding `isAdminApproved: true` or `extraField: "hack"` to `/messages/{shortCode}`.
2. **Counter Tampering on Message Create**: Creating `/messages/{shortCode}` with `likesCount: 9999` or `isPinned: true`.
3. **Timestamp Forgery on Message Create**: Providing a backdated client timestamp instead of `request.time`.
4. **ID Poisoning**: Attempting `get`/`create` on `/messages/../../etc/passwd` or a 200-char ID or mismatched `shortCode != messageId`.
5. **Unauthenticated Admin Edit/Pin**: Attempting to update `body`, `recipientName`, or `isPinned` on `/messages/{shortCode}` without verified admin privileges.
6. **Unauthorized Status Manipulation**: Attempting to change `/messages/{shortCode}` `status` from `'published'` to `'deleted'` or `'hidden'` as an anonymous user.
7. **Orphan Reply Injection**: Creating a `/replies/{replyId}` referencing a non-existent or `'hidden'` parent `messageId`.
8. **Out-of-Sync Reply Creation**: Creating a published reply without atomically incrementing parent `messages/{messageId}.repliesCount` by 1.
9. **Report Snooping (PII/Moderation Leak)**: Unauthenticated or non-admin user attempting `list` or `get` on `/reports/{reportId}` or `/admin_audit_logs/{logId}`.
10. **Email Spoofing Attack**: User with matching admin email string where `request.auth.token.email_verified == false` attempting admin write on `/site_settings/public`.
11. **TOTP Secret Cross-Access**: Admin or user attempting to read or write `/admin_totp/{otherUid}`.
12. **Banned Hashes Enumeration / Site Settings Tampering**: Unauthenticated user attempting `list` on `/banned_hashes` or updating `/site_settings/public`.
