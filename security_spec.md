# Security Specification & RBAC Matrix (Phase 6)

## 1. Role-Based Access Control (RBAC) Matrix

All privileged operations require a verified Firebase Auth account (`request.auth.token.email_verified == true`). Roles are sourced strictly from `/admins/{uid}` (never from client-supplied fields or unverified email claims). `active == false` immediately revokes all access.

| Role | Packages / Trekking / Services | Destinations / Itineraries / Blog / Gallery / FAQs / Team | Adventure Activities | Bookings / Inquiries | Customers & Newsletter PII | Reviews | Finance (Payments, Refunds, Invoices, Config, Audit) | Settings | Roles (`/admins`) | Activity Logs |
|---|---|---|---|---|---|---|---|---|---|---|
| Public (unauthenticated) | Read `published == true` | Read `published == true` (gallery/faqs/team public) | Read `published == true` | Create `new`/`new_inquiry` only (no admin fields, no `confirmed` price) | Create newsletter only | Read `approved`; create `pending` only | Read non-secret `paymentConfig` only | Read `siteSettings` | Denied | Denied |
| Authenticated non-admin / unverified | Same as public | Same as public | Same as public | Same as public | Same as public | Same as public | Same as public | Read `siteSettings` | Denied | Denied |
| `staff` (active) | Only if module in `assignedModules` | Only if module in `assignedModules` | Only if `activities` in `assignedModules` | Create/Read/Update only if `bookings` in `assignedModules` (**no delete**) | Only if `customers` in `assignedModules` (**no delete**) | Only if `reviews` in `assignedModules` | Only if `finance` in `assignedModules` (cannot self-verify online gateways or delete) | Only if `settings` in `assignedModules` | **Always Denied** (`roles` blocked in `assignedModules`) | Append own log; read only if `activity_logs` in `assignedModules` |
| `content_manager` (active) | Denied drafts/writes | Full CRUD on destinations, itineraries, blog, gallery, faqs, team | Denied drafts/writes | Denied | Denied | Full moderation | Denied | Denied | Denied | Append own log only |
| `booking_manager` (active) | Denied drafts/writes | Denied drafts/writes | Denied drafts/writes | Read/Update (**no permanent delete**) | Read/Create/Update (**no permanent delete**) | Full moderation | Denied | Denied | Denied | Append own log only |
| `administrator` / legacy `admin` (active) | Full CRUD | Full CRUD | Full CRUD | Full CRUD incl. delete | Full CRUD incl. delete | Full moderation | Full ledger ops (draft delete = `super_admin` only; payments/refunds/locks/logs never deleted) | Read/Update | Read only (no create/update/delete) | Append own log + read |
| `super_admin` / bootstrapped verified email | Full CRUD | Full CRUD | Full CRUD | Full CRUD incl. delete | Full CRUD incl. delete | Full moderation | Full ledger ops incl. draft invoice delete | Full CRUD | Full CRUD | Append own log + read |

## 2. Core Data Invariants
1. **Default Deny**: First rule block in both `firestore.rules` and `storage.rules` denies all unspecified paths.
2. **Email Spoofing Guard**: Bootstrapped admin and all `admins/{uid}` lookups mandate `request.auth.token.email_verified == true`.
3. **No Module Bleed / Escalation**: `hasAssignedModule(mod)` requires `myAdminDoc().role == 'staff'`, and `isValidAdminUser` explicitly forbids `'roles'` inside `assignedModules`.
4. **Actor Identity Binding**: Audit logs (`adminActivityLogs`, `paymentAuditLogs`), `payments`, `refunds`, and `invoices` enforce server-side equality between document actor UID/email and `request.auth.uid` / `request.auth.token.email`.
5. **Immutable Records**: `adminActivityLogs`, `paymentAuditLogs`, `transactionRefs`, `invoiceNumbers`, `payments` (`delete`), and `refunds` (`delete`) prohibit deletion/tampering.
6. **Least-Privilege PII & Drafts**: `newsletterSubscribers` requires `canManageCustomers()`; `inquiries` and `customers` permanent delete requires `isAdministrator()`; unpublished drafts are restricted to each module's manager role (never blanket `isAdmin()`).
7. **Server-Side Auth & Headers**: `POST /api/finance/validate-calculation` and `POST /api/payments/verify/:provider` verify Firebase RS256 ID tokens against Google public certs and enforce `email_verified == true`, rate limiting, and hardened HTTP headers.
8. **Storage Confinement**: `storage.rules` defaults to deny, restricts writes under `/public-media/**` strictly to verified content/admin roles with filename regex, MIME allowlist (`image/(jpeg|png|webp|avif)` or `application/pdf`), and file size limits (10 MB images, 15 MB PDFs).

## 3. Expanded Adversarial Test Scenarios (All Must Be Denied)
1. Unauthenticated read/list on `inquiries`, `customers`, `payments`, `refunds`, `invoices`, `adminActivityLogs`, `paymentAuditLogs`, `newsletterSubscribers`.
2. Non-admin verified user read/write on `admins`, `inquiries`, `payments`, `siteSettings`.
3. Spoofed bootstrapped email with `email_verified: false`.
4. Inactive admin (`active: false`) attempting any privileged read or write.
5. `staff` with `assignedModules: ['bookings']` attempting to read/write `payments` or delete `inquiries`.
6. `staff` with `assignedModules: ['roles']` injected via client payload.
7. `content_manager` attempting to read `inquiries`, `customers`, `newsletterSubscribers`, or `payments`.
8. `booking_manager` attempting to permanently delete `inquiries` or `customers` or read `payments`.
9. `administrator` attempting to create/update/delete `/admins/{uid}` or delete a draft invoice.
10. Public inquiry creation injecting `priceStatus: 'confirmed'`, `assignedAdminUid`, or `quotationAmountNpr`.
11. Shadow field injection (`{ isAdmin: true }`) on any collection create or update.
12. Audit log spoofing (`actorEmail != request.auth.token.email`) or deleting/updating an existing audit log or `invoiceNumbers` lock.
13. Client-side online gateway payment simulation (`status: 'verified_paid'` on `stripe`/`esewa`/`khalti`/`fonepay`).
14. Raw card field submission (`cardNumber`, `cvv`, `pan`) to `/api/finance/validate-calculation` or `/api/payments/*`.
15. Missing or forged Bearer JWT on `/api/finance/validate-calculation` and `/api/payments/verify/stripe`.
16. Oversized upload (> 10 MB image / > 15 MB PDF) or executable MIME type to `storage.rules`, or public read of `/private/*`.
17. Draft package/destination/itinerary/blog read by unauthenticated visitor or unrelated `staff` role.
18. Path/ID poisoning (`../../../bad$id!`) on any single-document rule.
