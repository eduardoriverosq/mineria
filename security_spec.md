# Security Specification — GeoVigía Los Bronces Firestore Rules

## 1. Data Invariants
1. **Verified Identity**: All reads and writes require an authenticated user with `request.auth.token.email_verified == true`.
2. **No PII Leakage**: `teamMembers` stores only `uid`, `displayName`, `organization`, and `role` (no email, phone, or residential address).
3. **Self-Role Escalation Prevention**: Users creating their own `/teamMembers/{userId}` document can only assign `role: "observador"`; only the bootstrapped admin (`visionbionica@gmail.com` with `email_verified == true`) can assign `"coordinador"`.
4. **Master Gate & Relational Sync**: Every `/preventiveSolutions/{solutionId}/evidences/{evidenceId}` document MUST reference an existing parent `/preventiveSolutions/{solutionId}`, with `solutionId` matching the path variable and immutable after creation. Creating an evidence record MUST occur atomically with updating the parent solution's `evidenceCount` and `updatedAt` via `getAfter(...)`.
5. **Terminal State Locking**: Once a `SolutionEvidence` reaches `verificationStatus == "verificada"` or a `SharedAlert` reaches `status == "resuelta"`, non-admin users cannot alter the record (immutable audit trail); admins retain override capability.
6. **Temporal Integrity**: `createdAt == request.time` on create (immutable on update) and `updatedAt == request.time` on both create and update.
7. **Strict Keys & Size Bounds**: Every document enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on action-based updates, `.size()` bounds on every string/list, and `isValidId()` on all document path IDs.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Admin Spoof**: `email: "visionbionica@gmail.com", email_verified: false` attempting to update any solution → `PERMISSION_DENIED`.
2. **Self-Assigned Role Escalation**: User creates `/teamMembers/{uid}` with `role: "coordinador"` → `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create `preventiveSolutions` with extra ghost field `isOfficialVerified: true` → `PERMISSION_DENIED`.
4. **Author Spoofing**: User A creates `sharedAlerts` with `authorId: "user_B"` → `PERMISSION_DENIED`.
5. **Orphaned Evidence Creation**: Create `/preventiveSolutions/nonexistent/evidences/ev1` → `PERMISSION_DENIED`.
6. **Non-Atomic Evidence Write**: Create evidence without updating parent `preventiveSolutions/{id}.updatedAt == request.time` in the same batch → `PERMISSION_DENIED`.
7. **Document ID Poisoning**: Create solution with a 200-char or invalid-character `solutionId` (`../admin`) → `PERMISSION_DENIED`.
8. **XSS Scheme Injection in Evidence URL**: Create evidence with `sourceUrl: "javascript:alert(1)"` → `PERMISSION_DENIED`.
9. **Terminal State Bypass on Evidence**: Non-admin updates an already `"verificada"` evidence summary or reverts status to `"pendiente"` → `PERMISSION_DENIED`.
10. **Terminal State Bypass on Alert**: Non-admin modifies a `"resuelta"` alert back to `"activa"` → `PERMISSION_DENIED`.
11. **Backdated Timestamp Forgery**: Create alert with client timestamp `createdAt` != `request.time` → `PERMISSION_DENIED`.
12. **Unbounded Array / Value Poisoning**: Update `preventiveSolutions` with `sectorIds` containing 15 items or invalid `expectedRiskReductionPct: 999` → `PERMISSION_DENIED`.
