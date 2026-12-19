import { NextResponse } from "next/server"
import { getVerifiedServerSession } from "@/lib/server-auth"
import { isCustomerRole } from "@/lib/rbac"
import type { CustomerRegistrationStatusDto } from "@/types/registration"

export async function GET(request: Request) {
  const ctx = await getVerifiedServerSession(request.headers)
  if (!ctx) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    )
  }

  if (!isCustomerRole(ctx.user.role) || !ctx.customerProfile) {
    return NextResponse.json(
      { error: "Customer registration profile not found" },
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
