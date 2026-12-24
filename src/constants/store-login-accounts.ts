export type StoreLoginAccountKey =
  | "super_admin"
  | "attach_vizag_manager"
  | "attach_bobbili_manager"
  | "manhar_manager"

export interface StoreLoginAccountOption {
  key: StoreLoginAccountKey
  label: string
  roleSummary: string
}

/**
 * Friendly, non-sensitive store login dropdown options.
 * Never store passwords, raw emails, or credentials here — the backend
 * resolves the actual PostgreSQL account and verifies the password securely.
 */
export const STORE_LOGIN_ACCOUNT_OPTIONS: readonly StoreLoginAccountOption[] = [
  {
    key: "super_admin",
    label: "Admin",
    roleSummary: "Super Admin · MANHAR & ATTACH",
  },
  {
    key: "attach_vizag_manager",
    label: "Vizag Manager",
    roleSummary: "Manager · ATTACH Visakhapatnam",
  },
  {
    key: "attach_bobbili_manager",
    label: "Bobbili Manager",
    roleSummary: "Manager · ATTACH Bobbili",
  },
  {
    key: "manhar_manager",
    label: "Manhar Manager",
    roleSummary: "Manager · MANHAR Shopping Mall",
  },
] as const
