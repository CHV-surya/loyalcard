import { NextResponse } from "next/server"
import { asc, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { homeContentItems } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"

const createHomeContentSchema = z.object({
  contentType: z.enum(["collection", "announcement", "banner"]),
  badge: z.string().trim().min(2).max(64),
  title: z.string().trim().min(2).max(160),
  subtitle: z.string().trim().max(160).optional().or(z.literal("")),
  summary: z.string().trim().min(4).max(800),
  accentTone: z.enum(["forest", "gold", "ivory"]).default("ivory"),
  imageUrl: z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("https://") || val.startsWith("http://"),
      "Image URL must be an uploaded Neon Object Storage URL."
    )
    .optional()
    .or(z.literal("")),
  startsAt: z.string().optional().or(z.literal("")),
  endsAt: z.string().optional().or(z.literal("")),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const items = await db
      .select()
      .from(homeContentItems)
      .where(eq(homeContentItems.businessId, guard.context.business.id))
      .orderBy(asc(homeContentItems.sortOrder), desc(homeContentItems.createdAt))

    return NextResponse.json({ items })
  } catch (error) {
    console.error("[GET /api/admin/home-content] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load storefront highlights." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `home-content:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createHomeContentSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid content item payload.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const startsAt = input.startsAt ? new Date(input.startsAt) : null
    const endsAt = input.endsAt ? new Date(input.endsAt) : null
    if (
      startsAt &&
      endsAt &&
      !Number.isNaN(startsAt.getTime()) &&
      !Number.isNaN(endsAt.getTime()) &&
      endsAt <= startsAt
    ) {
      return NextResponse.json(
        { error: "End date must be after start date." },
        { status: 400 }
      )
    }

    const db = getDb()
    const [created] = await db
      .insert(homeContentItems)
      .values({
        businessId: guard.context.business.id,
        contentType: input.contentType,
        badge: input.badge,
        title: input.title,
        subtitle: input.subtitle || null,
        summary: input.summary,
        accentTone: input.accentTone,
        imageUrl: input.imageUrl || null,
        startsAt: startsAt && !Number.isNaN(startsAt.getTime()) ? startsAt : null,
        endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
        createdByUserId: guard.context.user.id,
      })
      .returning()

    return NextResponse.json({ item: created }, { status: 201 })
  } catch (error) {
    console.error("[POST /api/admin/home-content] Failed:", error)
    return NextResponse.json(
      { error: "Unable to create storefront highlight." },
      { status: 500 }
    )
  }
}
