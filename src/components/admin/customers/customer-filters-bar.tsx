"use client"

import * as React from "react"
import {
  Calendar,
  ChevronDown,
  Filter,
  Plus,
  RotateCcw,
  Search,
  X,
} from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { CustomerStatus } from "@/types/customer"
import type { RegistrationDateFilter } from "@/lib/customer-utils"
import { cn } from "@/lib/utils"

interface CustomerFiltersBarProps {
  searchQuery: string
  statusFilter: "all" | CustomerStatus
  registrationFilter: RegistrationDateFilter
  hasActiveFilters: boolean
  businessTheme?: "manhar" | "attach"
  onSearchChange: (q: string) => void
  onStatusChange: (status: "all" | CustomerStatus) => void
  onRegistrationFilterChange: (filter: RegistrationDateFilter) => void
  onResetAll: () => void
  onAddCustomer?: () => void
}

const STATUS_OPTIONS: { value: "all" | CustomerStatus; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "vip", label: "VIP" },
  { value: "inactive", label: "Inactive" },
]

const REGISTRATION_OPTIONS: { value: RegistrationDateFilter; label: string }[] = [
  { value: "all", label: "All Registration Dates" },
  { value: "this_month", label: "Registered This Month" },
  { value: "last_30d", label: "Last 30 Days" },
  { value: "last_90d", label: "Last 90 Days" },
  { value: "older", label: "Older than 90 Days" },
]

export function CustomerFiltersBar({
  searchQuery,
  statusFilter,
  registrationFilter,
  hasActiveFilters,
  businessTheme = "manhar",
  onSearchChange,
  onStatusChange,
  onRegistrationFilterChange,
  onResetAll,
  onAddCustomer,
}: CustomerFiltersBarProps) {
  const isAttachTheme = businessTheme === "attach"
  const activeStatusLabel =
    STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label ?? "All Statuses"
  const activeRegLabel =
    REGISTRATION_OPTIONS.find((o) => o.value === registrationFilter)?.label ??
    "All Registration Dates"

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      {/* Search Box */}
      <div className="relative w-full lg:max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#5B6662]" />
        <Input
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search by name, phone number, or customer ID..."
          aria-label="Search customers"
          className="h-10 pl-10 pr-9 text-sm"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#5B6662] hover:text-[#1C2321]"
            aria-label="Clear search query"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {/* Dropdown Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="h-10 gap-2 rounded-xl" />
            }
          >
            <Filter className="size-3.5 text-[#063D2E]" />
            <span>{activeStatusLabel}</span>
            <ChevronDown className="size-3.5 text-[#5B6662]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-44 rounded-xl border border-[#E5DFCF] bg-white p-1 shadow-vastra"
          >
            {STATUS_OPTIONS.map((opt) => (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => onStatusChange(opt.value)}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium",
                  statusFilter === opt.value && "bg-[#F3E8CE]/70 text-[#022B20]"
                )}
              >
                {opt.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="h-10 gap-2 rounded-xl" />
            }
          >
            <Calendar className="size-3.5 text-[#063D2E]" />
            <span>{activeRegLabel}</span>
            <ChevronDown className="size-3.5 text-[#5B6662]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-52 rounded-xl border border-[#E5DFCF] bg-white p-1 shadow-vastra"
          >
            {REGISTRATION_OPTIONS.map((opt) => (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => onRegistrationFilterChange(opt.value)}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium",
                  registrationFilter === opt.value &&
                    "bg-[#F3E8CE]/70 text-[#022B20]"
                )}
              >
                {opt.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetAll}
            className="h-10 gap-1.5 rounded-xl text-xs text-[#063D2E]"
          >
            <RotateCcw className="size-3.5" />
            <span>Reset</span>
          </Button>
        )}

        {onAddCustomer && (
          <button
            type="button"
            data-testid="filters-add-customer-btn"
            onClick={onAddCustomer}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-4 text-xs font-bold tracking-wide text-white uppercase shadow-vastra-sm transition-opacity hover:opacity-92"
            style={{
              backgroundColor: isAttachTheme ? "#142B4A" : "#063D2E",
              borderColor: isAttachTheme ? "#D6B15E" : "#D9AD52",
            }}
          >
            <Plus
              className="size-4 stroke-[2.5]"
              style={{ color: isAttachTheme ? "#D6B15E" : "#D9AD52" }}
            />
            <span>ADD CUSTOMER</span>
          </button>
        )}
      </div>
    </div>
  )
}
