# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths reject reads and writes.
2. **RBAC Admin Gate**: Administrative mutations (`siteSettings`, `destinations`, `packages`, `blogPosts`, `galleryItems`, `faqs`, `teamMembers`, `inquiries` read/update/delete, `reviews` moderation) require a verified Firebase Auth user whose email matches the bootstrapped verified admin email (`ttfinance.app@gmail.com`) OR who has an existing record in `/admins/{request.auth.uid}`.
3. **Email Spoofing Guard**: Any email check MUST verify `request.auth.token.email_verified == true`.
4. **PII Isolation**: `/inquiries` contains personal contact data (`email`, `phone`, `fullName`). Public visitors may ONLY `create` a strictly validated inquiry with `status == 'new'` and `createdAt == request.time`. Only admins can `get`, `list`, `update`, or `delete` inquiries.
5. **Review Moderation Gate**: Public visitors may submit a review ONLY with `status == 'pending'`, `rating` between 1 and 5, bounded text length, and `createdAt == request.time`. Public `list` and `get` ONLY expose documents where `resource.data.status == 'approved'`.
6. **Public Draft Isolation**: `destinations`, `packages`, and `blogPosts` allow public reads only when `resource.data.published == true`.
7. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update. `updatedAt` must equal `request.time` on write.
8. **Strict Key & Type Guards**: Every write validates required + allowed keys via `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, bounded `.size()` on every string and array, and `isValidId()` on document path IDs.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Inquiry Read**: `GET /inquiries/inq-1` without auth.
2. **Non-Admin Inquiry List**: `LIST /inquiries` as a regular verified user.
3. **Pre-Approved Review Spoof**: `POST /reviews/rev-1` with `{ status: "approved", ... }`.
4. **Shadow Field Injection on Inquiry**: `POST /inquiries/inq-2` with extra `{ isAdmin: true }`.
5. **Fake Booking Status on Inquiry Create**: `POST /inquiries/inq-3` with `{ status: "quoted" }`.
6. **Forged Timestamp on Review**: `POST /reviews/rev-2` with client `createdAt` != `request.time`.
7. **Unverified Admin Email Spoof**: `PUT /siteSettings/company` with `email: "ttfinance.app@gmail.com"` and `email_verified: false`.
8. **Oversized String Poisoning**: `POST /inquiries/inq-4` with `message` > 3000 chars.
9. **ID Poisoning**: `POST /inquiries/../../../bad$id!` with invalid path characters.
10. **Self-Granted Admin Role**: `POST /admins/<uid>` by a non-admin user.
11. **Draft Package Leak**: `GET /packages/pkg-draft` by unauthenticated visitor when `published == false`.
12. **Rating Out-of-Bounds**: `POST /reviews/rev-3` with `rating: 99`.

## 3. Red Team Verification Checklist
- Default-deny catch-all rule placed first inside `match /databases/{database}/documents`.
- Every `allow list` validates `resource.data` directly (no blanket `isSignedIn()` or client-delegated security).
- Every `allow update` wraps logic in `isValid[Entity](incoming())`.
- Zero usage of `request.resource` inside `allow read` or `allow delete`.
- All strings checked with `.size()`. All IDs validated with `isValidId()`.
- Verified via `@firebase/eslint-plugin-security-rules`.
