# VASTRA Phase 8A — `localStorage` to Neon PostgreSQL Migration Strategy

> **Status**: Preparation only (Phase 8A). Existing `localStorage` prototype keys remain active and untouched until Phase 8B API & auth cutover.

---

## 1. Complete `localStorage` Key → Relational Table Mapping

| # | `localStorage` Key | Source Hook | Target PostgreSQL Table(s) |
| :--- | :--- | :--- | :--- |
| 1 | `vastra_store_auth_user` | `src/hooks/use-auth.tsx` | `roles`, `users`, `auth_identities`, `staff_profiles` |
| 2 | `vastra_customer_auth_session_v2` | `src/hooks/use-customer-auth.tsx` | `users`, `auth_identities`, `customer_profiles.user_id` |
| 3 | `vastra_admin_customers_v1` | `src/hooks/use-customers.tsx` | `customer_profiles`, `loyalty_memberships`, `stamp_transactions` (embedded `stampHistory`/`purchases`), `reward_redemptions` (embedded `rewardHistory`) |
| 4 | `vastra_stamp_transactions_v1` | `src/hooks/use-stamp-transactions.tsx` | `stamp_transactions` |
| 5 | `vastra_reward_definitions_v1` | `src/hooks/use-rewards.tsx` | `reward_definitions` |
| 6 | `vastra_reward_vouchers_v1` | `src/hooks/use-rewards.tsx` | `reward_vouchers` |
| 7 | `vastra_reward_redemptions_v1` | `src/hooks/use-rewards.tsx` | `reward_redemptions` |
| 8 | `vastra_campaigns_v1` | `src/hooks/use-campaigns.tsx` | `campaigns`, `campaign_audiences` |
| 9 | `vastra_birthday_config_v1` | `src/hooks/use-campaigns.tsx` | `store_settings` (`birthday_*` columns) |
| 10 | `vastra_birthday_grants_v1` | `src/hooks/use-campaigns.tsx` | `birthday_reward_grants` |
| 11 | `vastra_customer_notifications_v1` | `src/hooks/use-customer-wallet.tsx` | `customer_notifications` |
| 12 | `vastra_customer_notif_prefs_v1` | `src/hooks/use-customer-wallet.tsx` | `notification_preferences` |

---

## 2. Required Data Transformations

1. **IDs (`string` → `uuid`)**:
   - Prototype IDs (`cust-1042`, `rew-free-shirt`, `cmp-winter-handloom`) will map to generated `uuid` primary keys during Phase 8B seeding/import while preserving human-readable business identifiers (`customer_profiles` → `loyalty_memberships.membership_code = 'VST-1042'`, `reward_definitions.slug = 'rew-free-shirt'`, `stamp_transactions.transaction_code = 'TXN-2026-4902'`, `reward_redemptions.redemption_code = 'RDM-2026-3003'`).
2. **Enum Casing Normalization**:
   - `CustomerTier`: `"Silver" | "Gold" | "Royal"` → `"silver" | "gold" | "royal"`.
   - `CustomerGender`: `"Female" | "Male" | "Non-binary" | "Prefer not to say"` → `"female" | "male" | "non_binary" | "prefer_not_to_say"`.
   - `RewardCategory`: `"Signature Apparel" | "Atelier Voucher" | "Bespoke Service" | "VIP Preview"` → `"signature_apparel" | "atelier_voucher" | "bespoke_service" | "vip_preview"`.
3. **Phone Normalization**:
   - Compute `phone_normalized` (digits only, stripping leading `91` for 12-digit Indian numbers) to satisfy `customer_profiles_phone_normalized_uidx`.
4. **Timestamps & Schedules**:
   - Convert local datetime strings (`2026-12-10T10:30`) to ISO-8601 UTC / IST `timestamptz` (`2026-12-10T10:30:00+05:30`).
   - Convert human-friendly notification timestamps (`"2 hours ago"`, `"Yesterday"`) to exact `created_at` timestamps.
5. **Currency**:
   - Store `purchase_amount_inr` as `NUMERIC(12, 2)` rather than JS floating-point numbers.
6. **Uploaded Images (Base64 Data URLs)**:
   - Prototype `customImageDataUrl` and `customBannerDataUrl` strings stored in `localStorage` should be moved to external object storage (e.g., S3/R2/Vercel Blob) in Phase 8B/9 and referenced via `reward_definitions.image_url` / `campaigns.banner_url`.

---

## 3. Duplicate Records & Reconciliation Strategy

1. **Embedded vs. Ledger Stamp & Redemption Records**:
   - `vastra_admin_customers_v1` embeds `stampHistory[]` and `rewardHistory[]` alongside the dedicated ledgers `vastra_stamp_transactions_v1` and `vastra_reward_redemptions_v1`.
   - **Rule**: Import the dedicated ledgers first (authoritative), then reconcile any embedded legacy entries not already present using `(invoice_number, customer_id, date)` for stamps and `voucher_code` for redemptions.
2. **Duplicate Phone Numbers**:
   - Normalize all phone numbers before insert; if a collision exists in dirty prototype browser state, merge into the earlier `registrationDate` customer record and log a migration warning.
3. **Duplicate Vouchers / Redemptions / Birthday Grants**:
   - Enforced natively by PostgreSQL unique indexes (`reward_vouchers_customer_reward_cycle_uidx`, `reward_redemptions_voucher_id_uidx`, `birthday_reward_grants_customer_year_uidx`); import scripts must use `ON CONFLICT DO NOTHING` and emit an audit count.

---

## 4. Missing Fields to Populate During Phase 8B Cutover

- `auth_identities.password_hash`: Prototype auth uses mock passwords; real bcrypt/argon2 hashes must be provisioned during Phase 8B authentication setup.
- `loyalty_memberships.current_cycle_number`: Derived as `count(cycle_reset_applied redemptions for customer) + 1` (minimum `1`).
- `customer_notifications.customer_id`: Legacy seeded notifications without `customerId` map either to `NULL` (global store broadcast) or to `Ananya Sharma` (`VST-1042`) depending on whether they are personal (`notif-c1`, `notif-c4`) vs. store-wide (`notif-c5`).
- `notification_preferences`: Prototype stores a single preference object per browser (`vastra_customer_notif_prefs_v1`); in PostgreSQL, create a `1:1` row per customer in `notification_preferences`.

---

## 5. Recommended Phase 8B Import Order (Foreign-Key Safe)

1. `roles` & `store_settings`
2. `users`, `auth_identities`, `staff_profiles`
3. `customer_profiles`, `loyalty_memberships`, `notification_preferences`
4. `reward_definitions`
5. `stamp_transactions`
6. `reward_vouchers` → `reward_redemptions`
7. `campaigns` → `campaign_audiences` → `customer_notifications`
8. `birthday_reward_grants`
