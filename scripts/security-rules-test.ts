/**
 * Phase 6 Security & RBAC Verification Suite
 *
 * Covers:
 *  1. Static security rule invariant checks on firestore.rules & storage.rules
 *  2. Role-Based Access Control (RBAC) allow/deny matrix logic tests
 *  3. Live HTTP server security tests against http://localhost:3000
 *
 * Note: Full Firestore emulator runtime evaluation requires Java + firebase-tools,
 * which are not installed in this container. Re-run with the Firebase Emulator Suite
 * in CI before deploying rule changes.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  canAccessAdminModule,
  canDeleteSensitiveRecords,
  isAdministratorRole,
  normalizeAdminRole,
} from '../src/lib/adminRbacLogic.ts';
import type { AdminModule, AdminRole } from '../src/types/index.ts';

let passed = 0;
function test(name: string, fn: () => void | Promise<void>): Promise<void> | void {
  const res = fn();
  if (res && typeof (res as Promise<void>).then === 'function') {
    return (res as Promise<void>).then(() => {
      passed += 1;
      console.log(`PASS  ${name}`);
    });
  }
  passed += 1;
  console.log(`PASS  ${name}`);
}

async function main() {
  const firestoreRules = fs.readFileSync('firestore.rules', 'utf8');
  const storageRules = fs.readFileSync('storage.rules', 'utf8');

  // --- 1. Static Firestore Rules Invariant Checks ---
  test('firestore.rules uses rules_version = 2 and global default-deny first', () => {
    assert.match(firestoreRules, /rules_version\s*=\s*'2';/);
    const catchAllIdx = firestoreRules.indexOf('match /{document=**}');
    const firstCollectionIdx = firestoreRules.indexOf('match /siteSettings/');
    assert.ok(catchAllIdx > 0 && catchAllIdx < firstCollectionIdx, 'Default-deny must precede collections');
    assert.match(firestoreRules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  test('firestore.rules enforces email_verified on bootstrapped admin & active admin docs', () => {
    assert.match(firestoreRules, /function isVerified\(\)\s*\{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;/);
    assert.match(firestoreRules, /function isBootstrappedAdmin\(\)\s*\{\s*return isVerified\(\) && request\.auth\.token\.email == 'ttfinance\.app@gmail\.com';/);
    assert.match(firestoreRules, /myAdminDoc\(\)\.active != false/);
  });

  test('firestore.rules restricts hasAssignedModule to staff role and blocks roles escalation', () => {
    assert.match(firestoreRules, /function hasAssignedModule\(mod\)\s*\{[\s\S]*?myAdminDoc\(\)\.role == 'staff'/);
    assert.match(firestoreRules, /!\('roles' in data\.assignedModules\)/);
  });

  test('firestore.rules binds actorEmail/createdByEmail/requestedByEmail to request.auth.token.email', () => {
    assert.match(firestoreRules, /incoming\(\)\.actorEmail == request\.auth\.token\.email/);
    assert.match(firestoreRules, /incoming\(\)\.createdByEmail == request\.auth\.token\.email/);
    assert.match(firestoreRules, /incoming\(\)\.requestedByEmail == request\.auth\.token\.email/);
    assert.match(firestoreRules, /incoming\(\)\.verifiedByEmail == request\.auth\.token\.email/);
  });

  test('firestore.rules denies update/delete on immutable audit and lock collections', () => {
    for (const col of ['adminActivityLogs', 'paymentAuditLogs', 'transactionRefs', 'invoiceNumbers']) {
      const m = firestoreRules.match(new RegExp(`match \\/${col}\\/\\{[^}]+\\}\\s*\\{([\\s\\S]*?)\\n    \\}`));
      assert.ok(m, `Missing rule block for ${col}`);
      assert.match(m[1], /allow update, delete: if false;/, `${col} must block update/delete`);
    }
  });

  test('firestore.rules restricts sensitive PII deletes and newsletter reads', () => {
    const inqBlock = firestoreRules.match(/match \/inquiries\/\{inquiryId\}\s*\{([\s\S]*?)\n    \}/);
    assert.ok(inqBlock);
    assert.match(inqBlock[1], /allow delete: if isValidId\(inquiryId\) && isAdministrator\(\);/);
    assert.match(inqBlock[1], /incoming\(\)\.priceStatus in \['estimated', 'on_request'\]/);

    const custBlock = firestoreRules.match(/match \/customers\/\{customerId\}\s*\{([\s\S]*?)\n    \}/);
    assert.ok(custBlock);
    assert.match(custBlock[1], /allow delete: if isValidId\(customerId\) && isAdministrator\(\);/);

    const nlBlock = firestoreRules.match(/match \/newsletterSubscribers\/\{subId\}\s*\{([\s\S]*?)\n    \}/);
    assert.ok(nlBlock);
    assert.match(nlBlock[1], /allow get: if isValidId\(subId\) && canManageCustomers\(\);/);
    assert.match(nlBlock[1], /allow list: if canManageCustomers\(\);/);
    assert.match(nlBlock[1], /allow delete: if isValidId\(subId\) && isAdministrator\(\);/);
  });

  test('firestore.rules removes blanket isAdmin() fallback on draft content and packageServices', () => {
    for (const col of ['destinations', 'packages', 'packageServices', 'adventureActivities', 'itineraries', 'blogPosts']) {
      const m = firestoreRules.match(new RegExp(`match \\/${col}\\/\\{[^}]+\\}\\s*\\{([\\s\\S]*?)\\n    \\}`));
      assert.ok(m, `Missing ${col}`);
      assert.doesNotMatch(m[1], /\|\| isAdmin\(\)/, `${col} must not use blanket || isAdmin()`);
    }
  });

  test('firestore.rules has zero blanket isSignedIn() list rules and zero request.resource in read/delete', () => {
    assert.doesNotMatch(firestoreRules, /allow list:\s*if isSignedIn\(\)\s*;/);
    const readDeleteLines = firestoreRules
      .split('\n')
      .filter((l) => /^\s*allow (get|list|read|delete):/.test(l));
    for (const line of readDeleteLines) {
      assert.doesNotMatch(line, /request\.resource|incoming\(\)/, `Invalid incoming() in read/delete: ${line}`);
    }
  });

  test('firestore.rules prevents client-side online payment verification simulation', () => {
    assert.match(firestoreRules, /incoming\(\)\.status != 'verified_paid' \|\|[\s\S]*?existing\(\)\.method == 'bank_transfer'/);
  });

  // --- 2. Static Storage Rules Invariant Checks ---
  test('storage.rules uses default-deny, filename regex, MIME allowlist, and size limits', () => {
    assert.match(storageRules, /rules_version\s*=\s*'2';/);
    assert.match(storageRules, /match \/\{allPaths=\*\*\}\s*\{\s*allow read, write: if false;/);
    assert.match(storageRules, /request\.auth\.token\.email_verified == true/);
    assert.match(storageRules, /image\/\(jpeg\|png\|webp\|avif\)/);
    assert.match(storageRules, /application\/pdf/);
    assert.match(storageRules, /10 \* 1024 \* 1024/);
    assert.match(storageRules, /15 \* 1024 \* 1024/);
    assert.match(storageRules, /match \/private\/\{folder\}\/\{fileName\}[\s\S]*?allow write: if false;/);
  });

  // --- 3. RBAC Matrix Allowed & Denied Logic Tests ---
  test('RBAC: super_admin has full access including roles', () => {
    assert.equal(canAccessAdminModule('super_admin', [], 'roles'), true);
    assert.equal(canAccessAdminModule('super_admin', [], 'finance'), true);
    assert.equal(isAdministratorRole('super_admin'), true);
    assert.equal(canDeleteSensitiveRecords('super_admin'), true);
  });

  test('RBAC: administrator has operational/finance access but CANNOT manage roles', () => {
    assert.equal(canAccessAdminModule('administrator', [], 'roles'), false);
    assert.equal(canAccessAdminModule('administrator', [], 'finance'), true);
    assert.equal(canAccessAdminModule('administrator', [], 'settings'), true);
    assert.equal(canAccessAdminModule('administrator', [], 'activity_logs'), true);
    assert.equal(canDeleteSensitiveRecords('administrator'), true);
  });

  test('RBAC: content_manager is scoped strictly to content modules', () => {
    const allowed: AdminModule[] = ['overview', 'destinations', 'itineraries', 'blog', 'gallery', 'faqs', 'team', 'reviews'];
    const denied: AdminModule[] = ['packages', 'trekking', 'activities', 'bookings', 'customers', 'finance', 'settings', 'roles', 'activity_logs'];
    for (const m of allowed) assert.equal(canAccessAdminModule('content_manager', [], m), true, `Expected content_manager allow ${m}`);
    for (const m of denied) assert.equal(canAccessAdminModule('content_manager', [], m), false, `Expected content_manager deny ${m}`);
    assert.equal(canDeleteSensitiveRecords('content_manager'), false);
  });

  test('RBAC: booking_manager is scoped strictly to bookings/customers/reviews with no delete privilege', () => {
    assert.equal(canAccessAdminModule('booking_manager', [], 'bookings'), true);
    assert.equal(canAccessAdminModule('booking_manager', [], 'customers'), true);
    assert.equal(canAccessAdminModule('booking_manager', [], 'reviews'), true);
    assert.equal(canAccessAdminModule('booking_manager', [], 'finance'), false);
    assert.equal(canAccessAdminModule('booking_manager', [], 'packages'), false);
    assert.equal(canAccessAdminModule('booking_manager', [], 'roles'), false);
    assert.equal(canDeleteSensitiveRecords('booking_manager'), false);
  });

  test('RBAC: staff only accesses assignedModules and can NEVER access roles even if injected', () => {
    assert.equal(canAccessAdminModule('staff', ['bookings'], 'bookings'), true);
    assert.equal(canAccessAdminModule('staff', ['bookings'], 'finance'), false);
    assert.equal(canAccessAdminModule('staff', ['roles'], 'roles'), false);
    assert.equal(canAccessAdminModule('staff', [], 'customers'), false);
    assert.equal(canDeleteSensitiveRecords('staff'), false);
  });

  test('RBAC: null/unknown roles normalize safely to least privilege', () => {
    assert.equal(normalizeAdminRole('unknown_hacker_role'), 'staff');
    assert.equal(normalizeAdminRole('admin'), 'administrator');
    assert.equal(canAccessAdminModule(null as AdminRole | null, ['finance'], 'finance'), false);
    assert.equal(canDeleteSensitiveRecords(null), false);
  });

  // --- 4. Live Server Security Tests ---
  const base = 'http://localhost:3000';
  await test('HTTP: security headers present on API responses', async () => {
    const res = await fetch(`${base}/api/payments/providers/status`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  await test('HTTP: /api/finance/validate-calculation denies missing Bearer token (401)', async () => {
    const res = await fetch(`${base}/api/finance/validate-calculation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'invoice', subtotal: 1000, currency: 'USD' }),
    });
    assert.equal(res.status, 401);
  });

  await test('HTTP: /api/finance/validate-calculation denies forged JWT (401)', async () => {
    const forged = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from('{"sub":"attacker","email_verified":true}').toString('base64url')}.invalidsig`;
    const res = await fetch(`${base}/api/finance/validate-calculation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${forged}`,
      },
      body: JSON.stringify({ action: 'invoice', subtotal: 1000, currency: 'USD' }),
    });
    assert.equal(res.status, 401);
  });

  await test('HTTP: /api/payments/verify/stripe denies unauthenticated request (401)', async () => {
    const res = await fetch(`${base}/api/payments/verify/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionRef: 'ch_test_123' }),
    });
    assert.equal(res.status, 401);
  });

  await test('HTTP: /api/payments/checkout-session rejects raw card fields (400)', async () => {
    const res = await fetch(`${base}/api/payments/checkout-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'stripe', cardNumber: '4111111111111111', amount: 100, currency: 'USD', bookingReference: 'NHJ-001' }),
    });
    assert.equal(res.status, 400);
  });

  await test('HTTP: /api/payments/checkout-session and webhook fail closed (503)', async () => {
    const checkout = await fetch(`${base}/api/payments/checkout-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'stripe', amount: 100, currency: 'USD', bookingReference: 'NHJ-001' }),
    });
    assert.equal(checkout.status, 503);

    const webhook = await fetch(`${base}/api/payments/webhook/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'payment_intent.succeeded' }),
    });
    assert.equal(webhook.status, 503);
  });

  console.log(`\nALL_PHASE6_SECURITY_CHECKS_PASSED (${passed} checks)`);
}

main().catch((err) => {
  console.error('SECURITY TEST FAILED:', err);
  process.exit(1);
});
