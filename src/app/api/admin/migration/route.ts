import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  migrationService,
  type MigrationPayload,
} from "@/server/services/migration.service"

const migrationRequestSchema = z.object({
  mode: z.enum(["preview", "execute"]),
  payload: z.record(z.string(), z.unknown()),
})

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `migration:${guard.context.user.id}`,
    limit: 10,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = migrationRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide { mode: 'preview' | 'execute', payload: { ... } }." },
        { status: 400 }
      )
    }

    const report = await migrationService.run(
      parsed.data.payload as MigrationPayload,
      parsed.data.mode,
      guard.context.user.id
    )

    return NextResponse.json({ report })
  } catch (error) {
    console.error("[POST /api/admin/migration] Failed:", error)
    return NextResponse.json(
      { error: "Migration operation failed. No partial data was corrupted." },
      { status: 500 }
    )
  }
}
