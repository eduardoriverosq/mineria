/**
 * Security Rules Specification & Adversarial Test Matrix for GeoVigía Los Bronces.
 * Documents the exact allow/deny assertions covering the Dirty Dozen payloads
 * enforced in /firestore.rules for Firebase Emulator validation.
 */

export interface RulesTestCase {
  id: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  expected: 'ALLOW' | 'DENY';
  rationale: string;
  payloadSummary: Record<string, unknown>;
}

export const FIRESTORE_RULES_TEST_MATRIX: RulesTestCase[] = [
  {
    id: 'DD-01-unverified-email',
    collectionPath: '/preventiveSolutions/sol-las-tortolas-drenaje',
    operation: 'create',
    auth: { uid: 'user_unverified', email: 'spoof@example.com', email_verified: false },
    expected: 'DENY',
    rationale: 'isSignedIn() strictly requires request.auth.token.email_verified == true',
    payloadSummary: { code: 'PREV-LB-99', status: 'recomendada' },
  },
  {
    id: 'DD-02-role-self-elevation',
    collectionPath: '/teamMembers/user_1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'Self-registration must assign role == observador; coordinador is blocked',
    payloadSummary: { uid: 'user_1', role: 'coordinador', visibility: 'team' },
  },
  {
    id: 'DD-03-pii-injection',
    collectionPath: '/teamMembers/user_1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'hasOnly() rejects undeclared email/phone PII fields in team directory',
    payloadSummary: { uid: 'user_1', role: 'observador', email: 'observer@example.com' },
  },
  {
    id: 'DD-04-author-hijack',
    collectionPath: '/preventiveSolutions/sol-custom-1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'incoming().authorId must equal request.auth.uid',
    payloadSummary: { authorId: 'other_user', evidenceCount: 0 },
  },
  {
    id: 'DD-05-non-zero-initial-evidence-count',
    collectionPath: '/preventiveSolutions/sol-custom-2',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'New preventive solutions must start with evidenceCount == 0',
    payloadSummary: { authorId: 'user_1', evidenceCount: 5 },
  },
  {
    id: 'DD-06-javascript-url-xss',
    collectionPath: '/preventiveSolutions/sol-1/evidences/ev-1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'sourceUrl regex ^(|https://.*)$ rejects javascript: and http:// URLs',
    payloadSummary: { sourceUrl: 'javascript:alert(1)', verificationStatus: 'pendiente' },
  },
  {
    id: 'DD-07-self-verified-evidence-create',
    collectionPath: '/preventiveSolutions/sol-1/evidences/ev-2',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'New evidence records must be created with verificationStatus == pendiente',
    payloadSummary: { verificationStatus: 'verificada' },
  },
  {
    id: 'DD-08-orphan-evidence-without-parent-batch',
    collectionPath: '/preventiveSolutions/sol-1/evidences/ev-3',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'getAfter(parent).data.updatedAt == request.time enforces atomic batch update on parent solution',
    payloadSummary: { verificationStatus: 'pendiente', atomicParentTouch: false },
  },
  {
    id: 'DD-09-mutate-verified-evidence',
    collectionPath: '/preventiveSolutions/sol-1/evidences/ev-verified',
    operation: 'update',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'Non-admin cannot modify an evidence record once verificationStatus == verificada',
    payloadSummary: { verificationStatus: 'observada' },
  },
  {
    id: 'DD-10-shadow-update-immutable-author',
    collectionPath: '/sharedAlerts/al-1',
    operation: 'update',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'diff(existing()).affectedKeys().hasOnly([status, operatorNotes, updatedAt]) blocks authorId/title tampering',
    payloadSummary: { status: 'reconocida', authorId: 'hijacked_uid' },
  },
  {
    id: 'DD-11-reopen-resolved-alert-non-admin',
    collectionPath: '/sharedAlerts/al-resolved',
    operation: 'update',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'DENY',
    rationale: 'Non-admin cannot update an alert once existing().status == resuelta',
    payloadSummary: { status: 'activa' },
  },
  {
    id: 'DD-12-valid-atomic-evidence-batch',
    collectionPath: '/preventiveSolutions/sol-1/evidences/ev-valid',
    operation: 'create',
    auth: { uid: 'user_1', email: 'observer@example.com', email_verified: true },
    expected: 'ALLOW',
    rationale: 'Valid signed-in member with atomic batch updating parent solution updatedAt & evidenceCount + 1',
    payloadSummary: {
      solutionId: 'sol-1',
      evidenceType: 'verificacion_satelital',
      sourceUrl: 'https://snifa.sma.gob.cl/',
      observedDate: '2026-12-22',
      verificationStatus: 'pendiente',
      atomicParentTouch: true,
    },
  },
];
