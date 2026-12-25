import { Pool, neonConfig } from "@neondatabase/serverless"
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless"
import ws from "ws"
import * as schema from "./schema"

// Configure WebSocket constructor for Node.js environments (required for Neon Pool ACID transactions)
if (typeof WebSocket === "undefined") {
  neonConfig.webSocketConstructor = ws
}

export type VastraDatabase = NeonDatabase<typeof schema>

const globalForDb = globalThis as unknown as {
  __vastraNeonPool?: Pool
  __vastraDrizzleDb?: VastraDatabase
}

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local and set your Neon PostgreSQL connection string."
    )
  }
  return url
}

export function createDbClient(connectionString?: string): {
  pool: Pool
  db: VastraDatabase
} {
  const url = connectionString ?? getDatabaseUrl()
  const pool = new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 15_000,
    allowExitOnIdle: true,
  })
  // Prevent dropped idle Neon serverless WebSockets from emitting uncaught ErrorEvents
  pool.on("error", (err: unknown) => {
    console.warn(
      "[db/pool] Recycled idle Neon connection after socket error:",
      err instanceof Error ? err.message : String(err)
    )
  })
  const db = drizzle({ client: pool, schema })
  return { pool, db }
}

/**
 * Lazily initialized singleton database connection cached across Next.js dev HMR reloads.
 * Uses Neon serverless Pool so `db.transaction(...)` executes true PostgreSQL ACID transactions.
 */
export function getDb(): VastraDatabase {
  if (globalForDb.__vastraDrizzleDb) {
    return globalForDb.__vastraDrizzleDb
  }
  const { pool, db } = createDbClient()
  globalForDb.__vastraNeonPool = pool
  globalForDb.__vastraDrizzleDb = db
  return db
}

export async function closeDbPool(): Promise<void> {
  if (globalForDb.__vastraNeonPool) {
    await globalForDb.__vastraNeonPool.end()
    globalForDb.__vastraNeonPool = undefined
    globalForDb.__vastraDrizzleDb = undefined
  }
}

export { schema }
