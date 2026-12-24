import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { sessions } from "@/db/schema"
import { getVerifiedServerSession } from "@/lib/server-auth"
import { isCustomerRole } from "@/lib/rbac"
import type { CustomerRegistrationStatusDto } from "@/types/registration"

export async function GET(request: Request) {
  const ctx = await getVerifiedServerSession(request.headers)
  if (!ctx) {
    return NextResponse.json(
      {
        error: "Your account is no longer active or your session has ended.",
        code: "SESSION_INVALID",
      },
      { status: 401 }
    )
  }

  if (!isCustomerRole(ctx.user.role)) {
    return NextResponse.json(
      { error: "Customer registration profile not found" },
      { status: 403 }
    )
  }

  if (!ctx.customerProfile) {
    // Customer profile was deleted/archived — invalidate this session immediately
    const db = getDb()
    await db.delete(sessions).where(eq(sessions.id, ctx.sessionId))
    const brandDisplayName = ctx.business?.displayName || "MANHAR Shopping Mall"
    return NextResponse.json(
      {
        error: `Your account is no longer active. Please contact ${brandDisplayName} for assistance.`,
        code: "ACCOUNT_INACTIVE",
        accountInactive: true,
      },
      { status: 403 }
    )
  }

  const payload: CustomerRegistrationStatusDto = {
    authenticated: true,
    customerId: ctx.customerProfile.id,
    fullName: ctx.customerProfile.fullName,
    phone: ctx.customerProfile.phone,
    birthday: ctx.customerProfile.birthday,
    approvalStatus: ctx.customerProfile.approvalStatus,
    registrationRequestedAt: ctx.customerProfile.registrationRequestedAt,
    approvedAt: ctx.customerProfile.approvedAt,
    rejectedAt: ctx.customerProfile.rejectedAt,
    rejectionReason: ctx.customerProfile.rejectionReason,
  }

  return NextResponse.json(payload)
}
