/**
 * Safe, idempotent, non-destructive PostgreSQL migration for Super Admin & Location Manager roles.
 * - Adds 'manager' to app_role and staff_role_code enums
 * - Adds location_id and created_by_user_id to staff_profiles
 * - Seeds the 'manager' role record in roles table
 * Zero data loss; existing records are 100% preserved.
 */
import { config } from "dotenv"
config({ path: ".env.local" })

import { neon } from "@neondatabase/serverless"

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not configured in .env.local")
  const sql = neon(url)

  console.log("[migrate-manager-hierarchy] Applying safe additive schema changes...")

  await sql`ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'manager'`
  await sql`ALTER TYPE staff_role_code ADD VALUE IF NOT EXISTS 'manager'`

  await sql`
    ALTER TABLE staff_profiles
      ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES business_locations(id) ON DELETE RESTRICT,
      ADD COLUMN IF NOT EXISTS created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL
  `

  await sql`
    CREATE INDEX IF NOT EXISTS staff_profiles_location_id_idx
      ON staff_profiles (location_id)
  `

  await sql`
    INSERT INTO roles (code, name, description, permissions)
    VALUES (
      'manager',
      'Location Manager',
      'Location-scoped operational access for an assigned ATTACH branch (customer lookup, Scan & Stamp, billing, and local transaction visibility).',
      '["admin:dashboard","customers:read","stamps:issue","rewards:redeem"]'::jsonb
    )
    ON CONFLICT (code) DO NOTHING
  `

  const cols = await sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_name = 'staff_profiles'
      AND column_name IN ('location_id', 'created_by_user_id')
    ORDER BY column_name
  `
  const roleRows = await sql`SELECT code, name FROM roles ORDER BY code`
  console.log("[migrate-manager-hierarchy] Verified staff_profiles columns:", cols)
  console.log("[migrate-manager-hierarchy] Verified roles:", roleRows)
  console.log("[migrate-manager-hierarchy] Done!")
}

main().catch((err) => {
  console.error("[migrate-manager-hierarchy] FAILED:", err)
  process.exit(1)
})
