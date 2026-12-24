export type BusinessCode = "MANHAR" | "ATTACH"
export type AttachLocationCode = "VIZAG" | "BOBBILI"
export type AdminWorkspaceScope =
  | "OVERALL"
  | "MANHAR"
  | "ATTACH_VIZAG"
  | "ATTACH_BOBBILI"

export function normalizeAdminWorkspaceScope(
  value?: string | null
): AdminWorkspaceScope | null {
  const upper = value?.trim().toUpperCase()
  if (
    upper === "OVERALL" ||
    upper === "MANHAR" ||
    upper === "ATTACH_VIZAG" ||
    upper === "ATTACH_BOBBILI"
  ) {
    return upper
  }
  if (upper === "ATTACH") return "ATTACH_VIZAG"
  return null
}

/**
 * Deterministic UUIDs for the two core businesses and ATTACH's two locations.
 * MANHAR_BUSINESS_ID is also used as the safe PostgreSQL column default so
 * existing MANHAR rows and legacy inserts never fail during non-destructive migration.
 */
export const MANHAR_BUSINESS_ID = "00000000-0000-4000-a000-000000000001"
export const ATTACH_BUSINESS_ID = "00000000-0000-4000-a000-000000000002"

export const ATTACH_VIZAG_LOCATION_ID = "00000000-0000-4000-b000-000000000001"
export const ATTACH_BOBBILI_LOCATION_ID = "00000000-0000-4000-b000-000000000002"

export interface BusinessIdentity {
  id: string
  code: BusinessCode
  name: string
  displayName: string
  subtitle: string
  storeKey: string
}

export interface BusinessLocationSummary {
  id: string
  businessId: string
  code: string
  name: string
  shortName: string
}

export const BUSINESS_PRESETS: Record<BusinessCode, BusinessIdentity> = {
  MANHAR: {
    id: MANHAR_BUSINESS_ID,
    code: "MANHAR",
    name: "MANHAR",
    displayName: "MANHAR Shopping Mall",
    subtitle: "Shopping Mall",
    storeKey: "vastra_flagship",
  },
  ATTACH: {
    id: ATTACH_BUSINESS_ID,
    code: "ATTACH",
    name: "ATTACH",
    displayName: "ATTACH",
    subtitle: "Loyalty Club",
    storeKey: "attach_flagship",
  },
}

export const ATTACH_LOCATIONS_PRESET: readonly BusinessLocationSummary[] = [
  {
    id: ATTACH_VIZAG_LOCATION_ID,
    businessId: ATTACH_BUSINESS_ID,
    code: "VIZAG",
    name: "Vizag (Visakhapatnam)",
    shortName: "Vizag",
  },
  {
    id: ATTACH_BOBBILI_LOCATION_ID,
    businessId: ATTACH_BUSINESS_ID,
    code: "BOBBILI",
    name: "Bobbili",
    shortName: "Bobbili",
  },
] as const

export function normalizeBusinessCode(value?: string | null): BusinessCode {
  return value?.trim().toUpperCase() === "ATTACH" ? "ATTACH" : "MANHAR"
}

export function getStoreKeyForBusiness(code: BusinessCode): string {
  return code === "ATTACH" ? "attach_flagship" : "vastra_flagship"
}

export function getDefaultBusinessIdentity(
  code: BusinessCode = "MANHAR"
): BusinessIdentity {
  return BUSINESS_PRESETS[code]
}
