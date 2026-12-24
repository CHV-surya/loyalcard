import type { Metadata } from "next"
import { ShieldCheck } from "lucide-react"
import { RequireAdminGuard } from "@/components/auth/server-route-guards"
import { PageHeader } from "@/components/shared/page-header"
import { StatusBadge } from "@/components/shared/status-badge"
import { StoreSettingsPanel } from "@/components/admin/settings/store-settings-panel"
import { CustomerEntryQrPanel } from "@/components/admin/settings/customer-entry-qr-panel"
import { BirthdayBenefitConfigPanel } from "@/components/admin/settings/birthday-benefit-config-panel"
import { ManharDiscountPaymentPanel } from "@/components/admin/settings/manhar-discount-payment-panel"
import { MembershipTiersPanel } from "@/components/admin/settings/membership-tiers-panel"
import { StaffManagementPanel } from "@/components/admin/settings/staff-management-panel"
import { HomeContentPanel } from "@/components/admin/settings/home-content-panel"
import { LocalMigrationPanel } from "@/components/admin/settings/local-migration-panel"

export const metadata: Metadata = {
  title: "Store Settings",
}

export default function AdminSettingsPage() {
  return (
    <RequireAdminGuard>
      <div className="space-y-6">
        <PageHeader
          eyebrow="Admin Exclusive"
          title="Store Settings & Access Control"
          description="Manage MANHAR flagship configuration, Admin/Staff credentials, and safe data migration into Neon PostgreSQL."
          actions={
            <StatusBadge tone="gold">
              <ShieldCheck className="size-3.5" />
              <span>Admin Verified</span>
            </StatusBadge>
          }
        />

        {/* Live Customer Entry QR Code (/login/attach for ATTACH, /customer for MANHAR) */}
        <CustomerEntryQrPanel />

        {/* MANHAR Base Discount, Birthday Benefit Mode, PhonePe QR & WhatsApp */}
        <ManharDiscountPaymentPanel />

        {/* Configurable Silver, Gold & Platinum Birthday Benefit Amounts */}
        <BirthdayBenefitConfigPanel />

        {/* Silver, Gold & Platinum Membership Configuration */}
        <MembershipTiersPanel />

        {/* Neon-Backed Flagship & Loyalty Configuration */}
        <StoreSettingsPanel />

        {/* Real Admin-Only Staff Provisioning & Deactivation Panel */}
        <StaffManagementPanel />

        {/* Admin-Managed Customer Homepage Highlights & Banners */}
        <HomeContentPanel />

        {/* Safe Idempotent localStorage -> Neon Migration Utility */}
        <LocalMigrationPanel />
      </div>
    </RequireAdminGuard>
  )
}
