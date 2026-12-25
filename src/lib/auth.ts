import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { nextCookies } from "better-auth/next-js"
import { getDb } from "@/db/client"
import {
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "@/db/schema"
import { sendPasswordResetEmail } from "@/lib/email"

function computeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "VS"
  )
}

function normalizeOrigin(url: string | undefined): string | null {
  if (!url?.trim()) return null
  const withScheme = /^https?:\/\//i.test(url.trim())
    ? url.trim()
    : `https://${url.trim()}`
  try {
    return new URL(withScheme).origin
  } catch {
    return null
  }
}

function resolveBaseUrl(): string {
  return (
    normalizeOrigin(process.env.BETTER_AUTH_URL) ||
    normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeOrigin(process.env.VERCEL_URL) ||
    "http://localhost:3000"
  )
}

function resolveTrustedOrigins(): string[] {
  const origins = new Set<string>()
  const candidates = [
    resolveBaseUrl(),
    normalizeOrigin(process.env.BETTER_AUTH_URL),
    normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    normalizeOrigin(process.env.VERCEL_URL),
    ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",").map((s) =>
      normalizeOrigin(s)
    ) ?? []),
  ]

  for (const c of candidates) {
    if (c) origins.add(c)
  }

  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000")
    origins.add("http://127.0.0.1:3000")
  }

  return Array.from(origins)
}

function resolveSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "BETTER_AUTH_SECRET must be set to a strong 32+ character secret in production."
      )
    }
    return "vastra-dev-fallback-secret-replace-in-env-local-32chars"
  }
  return secret
}

const isProd = process.env.NODE_ENV === "production"
const useHttpsCookies = isProd && resolveBaseUrl().startsWith("https://")

export const auth = betterAuth({
  appName: "MANHAR Digital Loyalty",
  baseURL: resolveBaseUrl(),
  secret: resolveSecret(),
  trustedOrigins: resolveTrustedOrigins(),

  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
      rateLimit: rateLimits,
    },
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 4,
    maxPasswordLength: 128,
    autoSignIn: true,
    resetPasswordTokenExpiresIn: 60 * 30, // 30 minutes
    async sendResetPassword({ user, url }) {
      await sendPasswordResetEmail({
        to: user.email,
        userName: user.name || "MANHAR Member",
        resetUrl: url,
      })
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh sliding expiration every 24h
    cookieCache: {
      enabled: false, // always verify against PostgreSQL for authoritative revocation
    },
  },

  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 300, // Allow concurrent multi-manager store counters sharing one IP while keeping strict auth rules below
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 15,
      },
      "/sign-up/email": {
        window: 60,
        max: 15,
      },
      "/request-password-reset": {
        window: 300,
        max: 5,
      },
      "/reset-password": {
        window: 300,
        max: 5,
      },
    },
  },

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: true,
        defaultValue: "customer",
        input: false, // NEVER accept role from client signup/update payloads
      },
      accountType: {
        type: "string",
        required: true,
        defaultValue: "customer",
        input: false,
      },
      fullName: {
        type: "string",
        required: false,
        defaultValue: "",
        input: false,
      },
      avatarInitials: {
        type: "string",
        required: false,
        defaultValue: "VS",
        input: false,
      },
      phoneNormalized: {
        type: "string",
        required: false,
        input: false,
      },
      isActive: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const cleanName = (user.name || "").trim() || "MANHAR Member"
          return {
            data: {
              ...user,
              name: cleanName,
              fullName: cleanName,
              avatarInitials: computeInitials(cleanName),
              role: "customer",
              accountType: "customer",
              isActive: true,
            },
          }
        },
      },
    },
  },

  advanced: {
    database: {
      generateId: "uuid",
    },
    useSecureCookies: useHttpsCookies,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: useHttpsCookies,
      path: "/",
    },
  },

  plugins: [nextCookies()],
})

export type BetterAuthSession = typeof auth.$Infer.Session
