# Security Specification — 3M Leads CRM

## 1. Data Invariants
1. **Active User Gate**: Every authenticated read/write (excluding public enquiry submission and startup connection check) requires a valid signed-in user whose `users/{uid}` document has `active == true` (or the verified bootstrap Owner email `divyakudale8@gmail.com` with `email_verified == true`).
2. **Role Isolation (RBAC)**:
   - `owner`: Full access to leads, customers, appointments, quotations, payments, settings, team management, trash restore/empty, and activity logs.
   - `manager`: Full access to leads, customers, appointments, quotations, payments, publicLeads review, and soft-delete to trash. Cannot manage `users` roles or `settings` or permanently delete/empty trash.
   - `staff`: Can read/list/update ONLY `leads` where `createdBy == auth.uid || assignedTo == auth.uid`. Cannot read `publicLeads`, `activity`, `trash`, or other staff members' PII.
3. **Public Lead Isolation**: Unauthenticated users can ONLY `create` in `publicLeads/{id}` with strict field whitelist (`name`, `phone`, `car`, `service`, `message`, `language`, `status: 'Needs review'`, `createdAt == request.time`). They can NEVER `get`, `list`, `update`, or `delete` any collection.
4. **PII Isolation**: User emails reside only in `users/{uid}` (restricted to self, Manager, Owner). Non-PII assignee names live in `team/{uid}`. Customer phone/birthday data lives in `customers/{id}` (Owner/Manager only); non-PII referral labels live in `referralNames/{id}`.
5. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and never change on update. `createdBy` must equal `request.auth.uid` on creation and never change on update.
6. **Phone Uniqueness Index**: `phones/{phone10}` is keyed by exact 10-digit regex `^[0-9]{10}$`. Staff can `get` a specific phone doc to check duplicates without being able to `list` the entire `phones` collection.
7. **Master Gate on Subcollections**: `leads/{leadId}/calls` and `leads/{leadId}/history` enforce parent lead access via `get(/databases/.../leads/$(leadId))`. `customers/{customerId}/services` enforces Owner/Manager access.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Lead Read**: Anonymous client attempts `getDocs(collection(db, 'leads'))` -> DENIED.
2. **Public Form Read Leak**: Anonymous client attempts `getDocs(collection(db, 'publicLeads'))` -> DENIED.
3. **Public Form Status Tampering**: Anonymous client submits `publicLeads` with `status: 'Converted'` instead of `'Needs review'` -> DENIED.
4. **Public Form Shadow Field Injection**: Anonymous client submits `publicLeads` with `{ name, phone, service, status: 'Needs review', createdAt, isAdmin: true }` -> DENIED.
5. **Cross-Staff Lead Snooping**: Staff A attempts `getDoc(doc(db, 'leads', 'leadOwnedByStaffB'))` -> DENIED.
6. **Cross-Staff List Bypass**: Staff A runs `getDocs(collection(db, 'leads'))` without filtering `assignedTo`/`createdBy` -> DENIED.
7. **Privilege Escalation (Self-Role Promotion)**: Staff A updates `users/{staffAUid}` with `{ role: 'owner' }` -> DENIED.
8. **Inactive Staff Access**: Deactivated user (`active: false`) attempts `addDoc(collection(db, 'leads'), ...)` -> DENIED.
9. **Spoofed Creator / Timestamp**: Staff A creates a lead with `createdBy: 'ownerUid'` or backdated `createdAt` -> DENIED.
10. **ID Poisoning / Resource Exhaustion**: Attacker writes a 500-char doc ID or >120-char `name` or >15 `tags` -> DENIED.
11. **Phone Directory Scraping**: Staff A attempts `getDocs(collection(db, 'phones'))` (`list`) -> DENIED.
12. **Immutable Audit Log Tampering**: Manager or Staff attempts `updateDoc` or `deleteDoc` on `activity/{id}` -> DENIED.
