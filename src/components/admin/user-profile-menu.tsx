"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  ChevronDown,
  Crown,
  LogOut,
  Settings,
  Smartphone,
  UserCheck,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ConfirmModal } from "@/components/shared/vastra-modal"
import { useStoreAuth } from "@/hooks/use-auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"

export function UserProfileMenu() {
  const router = useRouter()
  const { user, business, assignedLocation, logout } = useStoreAuth()
  const isAttach = business.code === "ATTACH"
  const roleDisplayLabel =
    user.role === "admin"
      ? "Super Admin"
      : user.role === "manager"
        ? assignedLocation
          ? `${assignedLocation.shortName} Manager`
          : "Location Manager"
        : "Store Staff"
  const [confirmSignOut, setConfirmSignOut] = React.useState(false)

  const handleLogout = async () => {
    await logout()
    vastraToast.success(
      "Signed out",
      `Your ${business.name} Store Portal session has been securely ended.`
    )
    router.push(ROUTES.auth.login)
    router.refresh()
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E5DFCF] bg-white px-2.5 py-1.5 text-left transition-all hover:border-[#063D2E]/30 hover:bg-[#FDFBF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#063D2E]/25"
            />
          }
        >
          <Avatar size="sm" className="size-8">
            <AvatarFallback className="bg-[#063D2E] text-xs font-semibold text-[#D9AD52]">
              {user.avatarInitials}
            </AvatarFallback>
          </Avatar>

          <div className="hidden min-w-0 sm:block">
            <p className="max-w-[130px] truncate text-xs font-semibold text-[#1C2321]">
              {user.name}
            </p>
            <p className="text-[10px] font-medium tracking-wide text-[#5B6662] uppercase">
              {roleDisplayLabel}
            </p>
          </div>

          <ChevronDown className="hidden size-3.5 text-[#5B6662] sm:block" />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="w-60 rounded-2xl border border-[#E5DFCF] bg-white p-1.5 shadow-vastra-lg"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2.5 py-2">
              <p className="text-xs font-semibold text-[#1C2321]">{user.name}</p>
              <p className="truncate text-[11px] font-normal text-[#5B6662]">
                {user.email}
              </p>
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#F3E8CE] px-2 py-0.5 text-[10px] font-semibold text-[#022B20] uppercase">
                {user.role === "admin" ? (
                  <Crown className="size-3 text-[#B58A33]" />
                ) : (
                  <UserCheck className="size-3 text-[#063D2E]" />
                )}
                {user.role}
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>

          <DropdownMenuSeparator className="bg-[#EFEADE]" />

          {user.role === "admin" && (
            <DropdownMenuItem
              onClick={() => router.push(ROUTES.admin.settings)}
              className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium"
            >
              <Settings className="size-4 text-[#5B6662]" />
              <span>Store Settings</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuItem
            onClick={() =>
              router.push(isAttach ? "/login/attach" : ROUTES.customer.welcome)
            }
            className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium"
          >
            <Smartphone className="size-4 text-[#5B6662]" />
            <span>Customer Mobile App</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator className="bg-[#EFEADE]" />

          <DropdownMenuItem
            variant="destructive"
            onClick={() => setConfirmSignOut(true)}
            className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium"
          >
            <LogOut className="size-4" />
            <span>Sign Out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmModal
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title={`Sign out of ${business.name}?`}
        description="Your server session will be invalidated and you will be returned to the Store Sign In screen."
        confirmLabel="Sign Out"
        variant="destructive"
        onConfirm={handleLogout}
      />
    </>
  )
}
