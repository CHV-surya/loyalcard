"use client"

import * as React from "react"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { AdminHeader } from "@/components/admin/admin-header"
import { UpgradeRequestToastStack } from "@/components/admin/upgrade-request-toast-stack"
import { RegistrationRequestToastStack } from "@/components/admin/registration-request-toast-stack"
import { AdminUpgradeNotificationsProvider } from "@/hooks/use-admin-upgrade-notifications"
import { AdminRegistrationNotificationsProvider } from "@/hooks/use-admin-registration-notifications"

export function AdminShell({ children }: { children: React.ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [mobileOpen, setMobileOpen] = React.useState(false)

  return (
    <AdminUpgradeNotificationsProvider>
      <AdminRegistrationNotificationsProvider>
        <div className="flex min-h-screen bg-[#F8F5EC]">
        {/* Desktop Fixed Sidebar */}
        <aside className="sticky top-0 hidden h-screen shrink-0 border-r border-[#022B20] lg:block">
          <React.Suspense
            fallback={<div className="h-full w-[264px] bg-[#063D2E]" />}
          >
            <AdminSidebar
              collapsed={sidebarCollapsed}
              onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            />
          </React.Suspense>
        </aside>

        {/* Mobile / Tablet Drawer Sidebar */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="left"
            showCloseButton={false}
            className="w-[264px] border-r-0 bg-[#063D2E] p-0"
          >
            <SheetTitle className="sr-only">MANHAR Store Navigation</SheetTitle>
            <React.Suspense
              fallback={<div className="h-full w-[264px] bg-[#063D2E]" />}
            >
              <AdminSidebar
                isMobile
                onNavigate={() => setMobileOpen(false)}
              />
            </React.Suspense>
          </SheetContent>
        </Sheet>

        {/* Main Content Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <React.Suspense
            fallback={
              <header className="h-16 shrink-0 border-b border-[#E5DFCF] bg-[#FDFBF7]" />
            }
          >
            <AdminHeader onOpenMobileMenu={() => setMobileOpen(true)} />
          </React.Suspense>
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-7xl">{children}</div>
          </main>
        </div>

        {/* Live Top-Right Incoming Registration & Upgrade Notification Stack */}
        <aside
          aria-label="Live Admin Notifications"
          className="pointer-events-none fixed top-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:right-6"
        >
          <RegistrationRequestToastStack />
          <UpgradeRequestToastStack />
        </aside>
      </div>
      </AdminRegistrationNotificationsProvider>
    </AdminUpgradeNotificationsProvider>
  )
}
