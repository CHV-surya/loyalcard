"use client"

import * as React from "react"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { AdminHeader } from "@/components/admin/admin-header"
import { UpgradeRequestToastStack } from "@/components/admin/upgrade-request-toast-stack"
import { RegistrationRequestToastStack } from "@/components/admin/registration-request-toast-stack"
import { AdminUpgradeNotificationsProvider } from "@/hooks/use-admin-upgrade-notifications"
import { AdminRegistrationNotificationsProvider } from "@/hooks/use-admin-registration-notifications"
import { AdminLocationFilterProvider } from "@/hooks/use-admin-location-filter"
import { useStoreAuth } from "@/hooks/use-auth"
import { cn } from "@/lib/utils"

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { business, activeScope } = useStoreAuth()
  const isAttach = activeScope !== "MANHAR"
  const adminTheme = isAttach ? "attach" : "manhar"
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [mobileOpen, setMobileOpen] = React.useState(false)

  // Keep portaled dialogs, sheets, and dropdown menus aligned with the active business Admin theme
  React.useEffect(() => {
    document.documentElement.dataset.adminTheme = adminTheme
    return () => {
      delete document.documentElement.dataset.adminTheme
    }
  }, [adminTheme])

  return (
    <AdminLocationFilterProvider>
      <AdminUpgradeNotificationsProvider>
        <AdminRegistrationNotificationsProvider>
        <div
          data-admin-theme={adminTheme}
          className={cn(
            "flex min-h-screen",
            isAttach ? "bg-[#F7F8FA] text-[#202833]" : "bg-[#F8F5EC] text-[#1C2321]"
          )}
        >
        {/* Desktop Fixed Sidebar */}
        <aside
          className={cn(
            "sticky top-0 hidden h-screen shrink-0 border-r lg:block",
            isAttach ? "border-[#0D1F36]" : "border-[#022B20]"
          )}
        >
          <React.Suspense
            fallback={
              <div
                className={cn(
                  "h-full w-[264px]",
                  isAttach ? "bg-[#0D1F36]" : "bg-[#063D2E]"
                )}
              />
            }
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
            data-admin-theme={adminTheme}
            className={cn(
              "w-[264px] border-r-0 p-0",
              isAttach ? "bg-[#0D1F36]" : "bg-[#063D2E]"
            )}
          >
            <SheetTitle className="sr-only">
              {business.name} Store Navigation
            </SheetTitle>
            <React.Suspense
              fallback={
                <div
                  className={cn(
                    "h-full w-[264px]",
                    isAttach ? "bg-[#0D1F36]" : "bg-[#063D2E]"
                  )}
                />
              }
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
              <header
                className={cn(
                  "h-16 shrink-0 border-b",
                  isAttach
                    ? "border-[#E4E8ED] bg-white"
                    : "border-[#E5DFCF] bg-[#FDFBF7]"
                )}
              />
            }
          >
            <AdminHeader onOpenMobileMenu={() => setMobileOpen(true)} />
          </React.Suspense>
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div
              key={`${activeScope}:${business.id}`}
              className="mx-auto w-full max-w-7xl"
            >
              {children}
            </div>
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
    </AdminLocationFilterProvider>
  )
}
