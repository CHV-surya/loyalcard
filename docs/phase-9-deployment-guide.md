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
| `CRON_SECRET` | Yes | Strong 32+ character secret; Vercel automatically sends `Authorization: Bearer $CRON_SECRET` to `/api/cron/campaigns` |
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

## 4. Scheduled Campaign Automation (Vercel Cron)

`vercel.json` configures Vercel Cron:
- **Path**: `/api/cron/campaigns`
- **Schedule**: `*/5 * * * *` (every 5 minutes; adjust to daily if deploying on a Vercel Hobby plan which allows once-daily crons)
- **Authentication**: Timing-safe verification of `Authorization: Bearer $CRON_SECRET` (or authenticated Admin session for manual runs).
- **Audit Trail**: Every execution records `last_executed_at`, `last_execution_status`, `last_execution_error` on `campaigns` and appends an entry in `campaign_execution_logs`.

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
