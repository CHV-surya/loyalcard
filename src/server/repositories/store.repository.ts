import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { roles, storeSettings } from "@/db/schema"

export type StoreSettingsRow = typeof storeSettings.$inferSelect
export type RoleRow = typeof roles.$inferSelect

export const storeRepository = {
  async getSettings(storeKey = "vastra_flagship"): Promise<StoreSettingsRow | null> {
    const db = getDb()
    const [row] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeKey, storeKey))
      .limit(1)
    return row ?? null
  },

  async upsertSettings(
    values: Partial<typeof storeSettings.$inferInsert> & { storeKey?: string }
  ): Promise<StoreSettingsRow> {
    const db = getDb()
    const storeKey = values.storeKey ?? "vastra_flagship"
    const [row] = await db
      .insert(storeSettings)
      .values({ ...values, storeKey })
      .onConflictDoUpdate({
        target: storeSettings.storeKey,
        set: { ...values, updatedAt: new Date() },
      })
      .returning()
    return row
  },

  async listRoles(): Promise<RoleRow[]> {
    const db = getDb()
    return db.select().from(roles)
  },
}
