import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { roles, storeSettings } from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"

export type StoreSettingsRow = typeof storeSettings.$inferSelect
export type RoleRow = typeof roles.$inferSelect

export const storeRepository = {
  async getSettings(
    businessId: string = MANHAR_BUSINESS_ID
  ): Promise<StoreSettingsRow | null> {
    const db = getDb()
    const [row] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.businessId, businessId))
      .limit(1)
    return row ?? null
  },

  async upsertSettings(
    values: Partial<typeof storeSettings.$inferInsert> & {
      businessId?: string
      storeKey?: string
    }
  ): Promise<StoreSettingsRow> {
    const db = getDb()
    const businessId = values.businessId ?? MANHAR_BUSINESS_ID
    const storeKey =
      values.storeKey ??
      (businessId === ATTACH_BUSINESS_ID
        ? "attach_flagship"
        : "vastra_flagship")
    const [row] = await db
      .insert(storeSettings)
      .values({ ...values, businessId, storeKey })
      .onConflictDoUpdate({
        target: storeSettings.businessId,
        set: { ...values, businessId, storeKey, updatedAt: new Date() },
      })
      .returning()
    return row
  },

  async listRoles(): Promise<RoleRow[]> {
    const db = getDb()
    return db.select().from(roles)
  },
}
