import { NextResponse } from "next/server"
import { checkDatabaseHealth } from "@/server/services/database-health.service"

/**
 * Production-safe read-only database connectivity check.
 * Never exposes credentials, connection strings, schema counts, or raw driver errors.
 */
export async function GET() {
  try {
    const health = await checkDatabaseHealth()
    return NextResponse.json(
      {
        status: "ok",
        database: "neon-postgresql",
        latencyMs: health.latencyMs,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    )
  } catch (error) {
    console.error("[GET /api/health/db] Connectivity check failed:", error)
    return NextResponse.json(
      {
        status: "error",
        message: "Database connectivity check unavailable.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    )
  }
}
