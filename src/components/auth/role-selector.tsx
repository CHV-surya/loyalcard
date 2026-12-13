"use client"

import * as React from "react"
import { Crown, UserCheck } from "lucide-react"
import type { StoreRole } from "@/types/auth"
import { cn } from "@/lib/utils"

interface RoleSelectorProps {
  value: StoreRole
  onChange: (role: StoreRole) => void
  label?: string
}

const ROLES: {
  id: StoreRole
  title: string
  description: string
  icon: typeof Crown
}[] = [
  {
    id: "admin",
    title: "Admin",
    description: "Store owner & full control",
    icon: Crown,
  },
  {
    id: "staff",
    title: "Staff",
    description: "Front-desk & stamp counter",
    icon: UserCheck,
  },
]

export function RoleSelector({
  value,
  onChange,
  label = "Select Store Role",
}: RoleSelectorProps) {
  return (
    <div className="space-y-2">
      <span className="block text-[13px] font-medium text-[#1C2321]">{label}</span>
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={label}>
        {ROLES.map((role) => {
          const Icon = role.icon
          const selected = value === role.id
          return (
            <button
              key={role.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(role.id)}
              className={cn(
                "flex cursor-pointer flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-200",
                selected
                  ? "border-[#063D2E] bg-[#063D2E]/[0.04] ring-2 ring-[#063D2E]/15"
                  : "border-[#E5DFCF] bg-[#FDFBF7] hover:border-[#063D2E]/35"
              )}
            >
              <div className="mb-2 flex w-full items-center justify-between">
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-lg transition-colors",
                    selected
                      ? "bg-[#063D2E] text-[#D9AD52]"
                      : "bg-[#EDE8DC] text-[#5B6662]"
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
                <span
                  className={cn(
                    "size-4 rounded-full border-2 transition-colors",
                    selected
                      ? "border-[#063D2E] bg-[#063D2E] shadow-[inset_0_0_0_2.5px_white]"
                      : "border-[#C9C1AF]"
                  )}
                />
              </div>
              <span className="text-sm font-semibold text-[#1C2321]">{role.title}</span>
              <span className="mt-0.5 text-[11px] leading-snug text-[#5B6662]">
                {role.description}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
