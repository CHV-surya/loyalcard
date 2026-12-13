# VASTRA — Phase 9 Production Deployment Guide (Vercel + Neon)

## 1. Prerequisites

- **Neon PostgreSQL Project**: `vastra-loyalty` (already migrated through `drizzle/0003_serious_virginia_dare.sql`, 23 tables).
- **Neon S3-Compatible Object Storage**: `vastra-media` (`public_read` bucket) with scoped `storage:read` & `storage:write` credentials.
- **Vercel Account & CLI** (`npm i -g vercel && vercel login`) or GitHub repository linked to Vercel.

---

## 2. Required Production Environment Variables (Vercel Project Settings)

Configure these in **Vercel → Project Settings → Environment Variables** (Production & Preview). Never commit `.env.local`.

| Variable | Required | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | Neon pooled PostgreSQL connection string (`?sslmode=require`) |
| `DATABASE_URL_UNPOOLED` | Yes | Neon direct connection string (used for `drizzle-kit migrate`) |
| `BETTER_AUTH_SECRET` | Yes | Strong 32+ character random secret (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | Yes | Canonical HTTPS production origin (e.g. `https://loyalty.vastraatelier.in`) |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Optional | Additional comma-separated trusted origins if serving multiple custom domains |
| `STORAGE_S3_ENDPOINT` | Yes | Neon Object Storage S3 endpoint URL |
| `STORAGE_S3_REGION` | Yes | `ap-southeast-1` |
| `STORAGE_S3_BUCKET` | Yes | `vastra-media` |
| `STORAGE_S3_ACCESS_KEY_ID` | Yes | Scoped Neon storage access key ID (`nak_live_...`) |
| `STORAGE_S3_SECRET_ACCESS_KEY` | Yes | Scoped Neon storage secret key (`nsk_live_...`) |
| `STORAGE_S3_FORCE_PATH_STYLE` | Yes | `true` |
| `CRON_SECRET` | Yes | Strong 32+ character secret; sent by external scheduler (e.g. `cron-job.org`) in the `Authorization: Bearer <CRON_SECRET>` header to `/api/cron/campaigns` |
| `RESEND_API_KEY` | Optional* | Required to enable automated password reset emails via Resend |
| `EMAIL_FROM` | Optional* | Verified sender address (e.g. `VASTRA Concierge <concierge@vastraatelier.in>`) |

> \* If `RESEND_API_KEY` and `EMAIL_FROM` are omitted, password reset requests return HTTP `503` with an explicit configuration notice rather than falsely claiming an email was sent.

---

## 3. Database Migration & Initial Admin Bootstrap

```bash
# 1. Apply Drizzle migrations safely to Neon PostgreSQL
npm run db:migrate

# 2. Bootstrap the initial Store Admin (one-time; refuses if an Admin already exists)
VASTRA_BOOTSTRAP_ADMIN_NAME="Store Owner" \
VASTRA_BOOTSTRAP_ADMIN_EMAIL="admin@vastraatelier.in" \
VASTRA_BOOTSTRAP_ADMIN_PASSWORD="StrongPassword123!" \
npm run auth:bootstrap-admin
```

---

## 4. Scheduled Campaign Automation (External Cron for Vercel Hobby)

Vercel Hobby plans restrict built-in Vercel Cron jobs to once per day. To run scheduled campaign automation **every 5 minutes** without upgrading to Vercel Pro, `vercel.json` intentionally omits the `crons` key and delegates scheduling to a free external cron service such as **[cron-job.org](https://cron-job.org)**.

### Endpoint Summary
- **Endpoint**: `POST https://<your-production-domain>/api/cron/campaigns` *(both `POST` and `GET` are supported)*
- **Recommended Schedule**: Every 5 minutes (`*/5 * * * *`)
- **Authentication Header**: `Authorization: Bearer <CRON_SECRET>`
  - Validated server-side using `crypto.timingSafeEqual` against `process.env.CRON_SECRET`.
  - Secrets in URL query parameters (`?secret=...`, `?token=...`) are explicitly rejected with HTTP `400` to prevent credential leakage in access logs.
  - Store Admins may also trigger `POST /api/cron/campaigns` manually via the **Run Scheduler** button in `/admin/campaigns`.
- **Overlap & Duplicate Protection**:
  1. **Job-Level Distributed Lock**: Atomic PostgreSQL lease (`lock:cron:campaigns` in `rate_limits`, 90-second crash-safe TTL) prevents overlapping executions across serverless instances; concurrent invocations return HTTP `200` with `skipped: true`.
  2. **Campaign-Level Atomic Claim**: Conditional `UPDATE campaigns SET status = 'active' WHERE status = 'scheduled'`.
  3. **Notification Deduplication**: Unique per-campaign customer notification inserts respecting `notification_preferences`.
- **Audit Trail**: Every execution records `last_executed_at`, `last_execution_status`, `last_execution_error` on `campaigns` and appends an entry in `campaign_execution_logs`.

### Step-by-Step Setup on cron-job.org (Free Plan)
1. Deploy the application to Vercel (Hobby) and confirm `CRON_SECRET` (32+ random characters) is configured in **Vercel → Project Settings → Environment Variables** for **Production**.
2. Sign in to [cron-job.org](https://cron-job.org) and click **Create cronjob**.
3. Configure the job fields:
   - **Title**: `MANHAR Scheduled Campaigns (5m)`
   - **URL**: `https://<your-production-domain>/api/cron/campaigns` *(do NOT append any secret to the URL)*
   - **Execution schedule**: Every `5` minutes (`*/5 * * * *`)
4. Open the **Advanced** tab:
   - **Request method**: `POST` *(or `GET`)*
   - **Headers**: Click **Add**, set:
     - **Key**: `Authorization`
     - **Value**: `Bearer <your-exact-CRON_SECRET-value>`
   - **Request timeout**: `30` seconds
5. Save and enable the cronjob, then click **Test run** and verify it returns HTTP `200` with `{"ok":true,"triggerType":"cron","skipped":false,"summary":{...}}`.

### Manual CLI Smoke Test (Before Enabling cron-job.org)
```bash
# Should return 401 Unauthorized (no header)
curl -i -X POST https://<your-production-domain>/api/cron/campaigns

# Should return 400 Bad Request (query secret blocked)
curl -i "https://<your-production-domain>/api/cron/campaigns?secret=test"

# Should return 200 OK with JSON summary
curl -i -X POST https://<your-production-domain>/api/cron/campaigns \
  -H "Authorization: Bearer <YOUR_CRON_SECRET>"
```

---

## 5. Production Deployment Steps

```bash
# Install Vercel CLI if not installed
npm install -g vercel

# Authenticate and link project
vercel login
vercel link

# Pull / configure environment variables in Vercel dashboard, then deploy
vercel --prod
```

After deployment:
1. Verify `GET https://<your-domain>/api/health/db` returns `{"status":"ok","database":"neon-postgresql",...}`.
2. Verify HTTPS response headers (`Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`).
3. Sign in at `https://<your-domain>/login` with your bootstrapped Store Admin credentials and verify HTTP-only `__Secure-better-auth.session_token` cookie is set.
4. Provision Staff accounts in `/admin/settings` and verify Staff RBAC boundaries.
