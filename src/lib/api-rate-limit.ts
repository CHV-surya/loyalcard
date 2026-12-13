import "server-only"

import { sql } from "drizzle-orm"
import { NextResponse } from "next/server"
import { getDb } from "@/db"
import { rateLimits } from "@/db/schema"

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }
  const realIp = request.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp
  return "unknown"
}

/**
 * Distributed PostgreSQL-backed API rate limiter using the shared `rate_limits` table.
 * Atomic `INSERT ... ON CONFLICT (key) DO UPDATE` safely coordinates limits across
 * multiple Vercel serverless instances without requiring a separate Redis cluster.
 */
export async function checkApiRateLimit(params: {
  key: string
  limit: number
  windowMs: number
}): Promise<{ ok: true; remaining: number } | { ok: false; response: NextResponse }> {
  const now = Date.now()
  const dbKey = `api:${params.key}`

  try {
    const db = getDb()
    const [row] = await db
      .insert(rateLimits)
      .values({
        key: dbKey,
        count: 1,
        lastRequest: now,
      })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`CASE WHEN (${now}::bigint - ${rateLimits.lastRequest}) >= ${params.windowMs}::bigint THEN 1 ELSE ${rateLimits.count} + 1 END`,
          lastRequest: sql`CASE WHEN (${now}::bigint - ${rateLimits.lastRequest}) >= ${params.windowMs}::bigint THEN ${now}::bigint ELSE ${rateLimits.lastRequest} END`,
        },
      })
      .returning({
        count: rateLimits.count,
        lastRequest: rateLimits.lastRequest,
      })

    if (!row) {
      return { ok: true, remaining: params.limit }
    }

    if (row.count > params.limit) {
      const elapsedMs = Math.max(0, now - row.lastRequest)
      const retryAfterSec = Math.max(
        1,
        Math.ceil((params.windowMs - elapsedMs) / 1000)
      )
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: `Too many requests. Please wait ${retryAfterSec}s before trying again.`,
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(retryAfterSec),
              "X-RateLimit-Limit": String(params.limit),
              "X-RateLimit-Remaining": "0",
            },
          }
        ),
      }
    }

    return {
      ok: true,
      remaining: Math.max(0, params.limit - row.count),
    }
  } catch (error) {
    // Log rate-limiter DB error without breaking legitimate store counter operations
    console.error("[checkApiRateLimit] PostgreSQL rate limit check error:", error)
    return { ok: true, remaining: params.limit }
  }
}
