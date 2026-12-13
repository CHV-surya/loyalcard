import { sql } from "drizzle-orm"
import { getDb } from "@/db"

export interface DatabaseHealthResult {
  connected: boolean
  postgresVersion: string
  tableCount: number
  latencyMs: number
}

export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  const startedAt = Date.now()
  const db = getDb()

  const versionResult = await db.execute<{ version: string }>(
    sql`SELECT version() AS version`
  )
  const tablesResult = await db.execute<{ table_count: string }>(
    sql`SELECT COUNT(*)::text AS table_count FROM information_schema.tables WHERE table_schema = 'public'`
  )

  return {
    connected: true,
    postgresVersion: versionResult.rows[0]?.version ?? "unknown",
    tableCount: Number.parseInt(tablesResult.rows[0]?.table_count ?? "0", 10),
    latencyMs: Date.now() - startedAt,
  }
}
