import { config } from "dotenv"
import { defineConfig } from "drizzle-kit"

config({ path: ".env.local" })
config({ path: ".env" })

const migrationUrl =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL

if (!migrationUrl) {
  throw new Error(
    "Missing DATABASE_URL_UNPOOLED or DATABASE_URL for Drizzle Kit."
  )
}

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationUrl,
  },
  verbose: true,
  strict: true,
})
