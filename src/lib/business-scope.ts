import "server-only"

import { and, asc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import { businesses, businessLocations } from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  ATTACH_LOCATIONS_PRESET,
  BUSINESS_PRESETS,
  getStoreKeyForBusiness,
  MANHAR_BUSINESS_ID,
  normalizeBusinessCode,
  type BusinessCode,
  type BusinessIdentity,
  type BusinessLocationSummary,
} from "@/constants/businesses"

export interface ResolvedBusinessContext {
  business: BusinessIdentity
  locations: BusinessLocationSummary[]
}

const BUSINESS_CACHE_TTL_MS = 5 * 60_000
const businessByIdCache = new Map<
  string,
  { value: ResolvedBusinessContext; expiresAt: number }
>()

export async function resolveBusinessById(
  businessId?: string | null
): Promise<ResolvedBusinessContext> {
  const targetId = businessId || MANHAR_BUSINESS_ID
  const now = Date.now()
  const cached = businessByIdCache.get(targetId)
  if (cached && cached.expiresAt > now) {
    return cached.value
  }

  const db = getDb()

  const [[biz], locs] = await Promise.all([
    db.select().from(businesses).where(eq(businesses.id, targetId)).limit(1),
    db
      .select()
      .from(businessLocations)
      .where(
        and(
          eq(businessLocations.businessId, targetId),
          eq(businessLocations.isActive, true)
        )
      )
      .orderBy(asc(businessLocations.name)),
  ])

  if (!biz) {
    const fallbackCode: BusinessCode =
      targetId === ATTACH_BUSINESS_ID ? "ATTACH" : "MANHAR"
    const fallbackResult: ResolvedBusinessContext = {
      business: BUSINESS_PRESETS[fallbackCode],
      locations:
        fallbackCode === "ATTACH" ? [...ATTACH_LOCATIONS_PRESET] : [],
    }
    businessByIdCache.set(targetId, {
      value: fallbackResult,
      expiresAt: now + BUSINESS_CACHE_TTL_MS,
    })
    return fallbackResult
  }

  const code = normalizeBusinessCode(biz.code)
  const sanitizedDisplayName =
    code === "ATTACH"
      ? biz.displayName.replace(/\s*loyalty\s*club\s*(admin)?/gi, "").trim() ||
        "ATTACH"
      : biz.displayName
  const sanitizedSubtitle =
    code === "ATTACH" && /loyalty\s*club/i.test(biz.subtitle ?? "")
      ? ""
      : biz.subtitle

  const resolved: ResolvedBusinessContext = {
    business: {
      id: biz.id,
      code,
      name: biz.name,
      displayName: sanitizedDisplayName,
      subtitle: sanitizedSubtitle,
      storeKey: getStoreKeyForBusiness(code),
    },
    locations: locs.map((l) => ({
      id: l.id,
      businessId: l.businessId,
      code: l.code,
      name: l.name,
      shortName: l.shortName,
    })),
  }

  businessByIdCache.set(targetId, {
    value: resolved,
    expiresAt: now + BUSINESS_CACHE_TTL_MS,
  })
  return resolved
}

export async function resolveBusinessByCode(
  codeRaw?: string | null
): Promise<ResolvedBusinessContext> {
  const code = normalizeBusinessCode(codeRaw)
  const targetId = code === "ATTACH" ? ATTACH_BUSINESS_ID : MANHAR_BUSINESS_ID
  return resolveBusinessById(targetId)
}

export async function resolveLocationForBusiness(
  businessId: string,
  locationCodeOrId?: string | null
): Promise<BusinessLocationSummary | null> {
  const raw = locationCodeOrId?.trim()
  if (!raw || raw.toLowerCase() === "all") return null

  const db = getDb()
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)

  const [loc] = await db
    .select()
    .from(businessLocations)
    .where(
      and(
        eq(businessLocations.businessId, businessId),
        eq(businessLocations.isActive, true),
        isUuid
          ? eq(businessLocations.id, raw)
          : eq(businessLocations.code, raw.toUpperCase())
      )
    )
    .limit(1)

  if (!loc) return null

  return {
    id: loc.id,
    businessId: loc.businessId,
    code: loc.code,
    name: loc.name,
    shortName: loc.shortName,
  }
}

/**
 * Resolves the authorized location filter for an Admin API request.
 * - For businesses without locations (MANHAR), always returns `null` (no location filter).
 * - For ATTACH, validates the query param against ATTACH's locations only.
 */
export function resolveAuthorizedLocationFilter(
  allowedLocations: readonly BusinessLocationSummary[],
  requestUrl: string
): { locationId: string | null; locationCode: string | null } {
  if (allowedLocations.length === 0) {
    return { locationId: null, locationCode: null }
  }
  let raw: string | null = null
  try {
    const url = new URL(requestUrl)
    raw =
      url.searchParams.get("locationId") ??
      url.searchParams.get("location") ??
      null
  } catch {
    return { locationId: null, locationCode: null }
  }

  const trimmed = raw?.trim()
  if (!trimmed || trimmed.toLowerCase() === "all") {
    return { locationId: null, locationCode: null }
  }

  const upper = trimmed.toUpperCase()
  const matched = allowedLocations.find(
    (loc) =>
      loc.id === trimmed ||
      loc.code.toUpperCase() === upper ||
      loc.shortName.toUpperCase() === upper
  )

  if (!matched) {
    return { locationId: null, locationCode: null }
  }

  return { locationId: matched.id, locationCode: matched.code }
}

/**
 * Resolves the authoritative location filter for any Admin/Manager API request:
 * - Location Manager (`assignedLocation` set): ALWAYS locked to `assignedLocation.id`.
 *   Client query parameters cannot bypass or widen the Manager's assigned location.
 * - Super Admin on a specific ATTACH branch (`selectedLocation` set): uses `selectedLocation.id`.
 * - Super Admin on MANHAR / Overall: returns `null` (or query param if explicitly filtered).
 */
export function resolveSessionLocationScope(
  ctx: {
    assignedLocation?: BusinessLocationSummary | null
    selectedLocation?: BusinessLocationSummary | null
    locations: readonly BusinessLocationSummary[]
  },
  requestUrl?: string
): { locationId: string | null; locationCode: string | null } {
  if (ctx.assignedLocation) {
    return {
      locationId: ctx.assignedLocation.id,
      locationCode: ctx.assignedLocation.code,
    }
  }
  if (ctx.selectedLocation) {
    return {
      locationId: ctx.selectedLocation.id,
      locationCode: ctx.selectedLocation.code,
    }
  }
  if (requestUrl) {
    return resolveAuthorizedLocationFilter(ctx.locations, requestUrl)
  }
  return { locationId: null, locationCode: null }
}
