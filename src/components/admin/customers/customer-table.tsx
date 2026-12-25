"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Trash2,
  Users,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import {
  formatBirthday,
  formatIsoDate,
  getCustomerHomeLocationLabel,
  getCustomerInitials,
} from "@/lib/customer-utils"
import { ROUTES } from "@/constants/routes"
import type { Customer, CustomerStatus } from "@/types/customer"
import { cn } from "@/lib/utils"

export type CustomerSortField =
  | "fullName"
  | "totalVisits"
  | "totalStampsEarned"
  | "availableRewards"
  | "lastVisitDate"
  | "registrationDate"

export type SortDirection = "asc" | "desc"

interface CustomerTableProps {
  customers: Customer[]
  totalUnfilteredCount: number
  selectedIds: Set<string>
  onToggleSelect: (customerId: string) => void
  onToggleSelectAllVisible: (visibleIds: string[], selectAll: boolean) => void
  onWhatsAppCustomer: (customer: Customer) => void
  sortField: CustomerSortField
  sortDirection: SortDirection
  currentPage: number
  pageSize: number
  hasActiveFilters: boolean
  onSortChange: (field: CustomerSortField) => void
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  onEdit: (customer: Customer) => void
  onDelete: (customer: Customer) => void
  canDelete?: boolean
  onResetFilters: () => void
  onAddCustomer: () => void
}

const STATUS_BADGE: Record<
  CustomerStatus,
  { label: string; tone: "success" | "gold" | "neutral" }
> = {
  active: { label: "Active", tone: "success" },
  vip: { label: "VIP", tone: "gold" },
  inactive: { label: "Inactive", tone: "neutral" },
}

function SortableHeader({
  label,
  field,
  activeField,
  direction,
  onSort,
  align = "left",
}: {
  label: string
  field: CustomerSortField
  activeField: CustomerSortField
  direction: SortDirection
  onSort: (field: CustomerSortField) => void
  align?: "left" | "center" | "right"
}) {
  const isActive = activeField === field
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold tracking-wider uppercase transition-colors hover:text-[#063D2E]",
        isActive ? "text-[#063D2E]" : "text-[#5B6662]",
        align === "center" && "justify-center",
        align === "right" && "justify-end"
      )}
    >
      <span>{label}</span>
      {isActive ? (
        direction === "asc" ? (
          <ArrowUp className="size-3.5 text-[#063D2E]" />
        ) : (
          <ArrowDown className="size-3.5 text-[#063D2E]" />
        )
      ) : (
        <ArrowUpDown className="size-3 opacity-55" />
      )}
    </button>
  )
}

export function CustomerTable({
  customers,
  totalUnfilteredCount,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllVisible,
  onWhatsAppCustomer,
  sortField,
  sortDirection,
  currentPage,
  pageSize,
  hasActiveFilters,
  onSortChange,
  onPageChange,
  onPageSizeChange,
  onEdit,
  onDelete,
  canDelete = false,
  onResetFilters,
  onAddCustomer,
}: CustomerTableProps) {
  const router = useRouter()
  const totalPages = Math.max(1, Math.ceil(customers.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIndex = (safePage - 1) * pageSize
  const paginated = customers.slice(startIndex, startIndex + pageSize)
  const rangeStart = customers.length === 0 ? 0 : startIndex + 1
  const rangeEnd = Math.min(startIndex + pageSize, customers.length)

  const filteredIds = React.useMemo(
    () => customers.map((c) => c.id),
    [customers]
  )
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIds.has(id))
  const someFilteredSelected =
    !allFilteredSelected && filteredIds.some((id) => selectedIds.has(id))
  const selectAllRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected
    }
  }, [someFilteredSelected])

  if (customers.length === 0) {
    return (
      <EmptyState
        icon={<Users className="size-6" />}
        title={
          totalUnfilteredCount === 0
            ? "No customers registered yet"
            : "No customers match your filters"
        }
        description={
          totalUnfilteredCount === 0
            ? "Add your first customer to begin tracking visits and loyalty progress."
            : "Try adjusting your search query, status, registration date, or segment filter."
        }
        action={
          hasActiveFilters ? (
            <Button variant="outline" size="sm" onClick={onResetFilters}>
              Reset All Filters
            </Button>
          ) : (
            <Button size="sm" onClick={onAddCustomer}>
              Add Customer
            </Button>
          )
        }
      />
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5DFCF] bg-white shadow-vastra-sm">
      {/* Desktop & Tablet Data Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1220px] text-left text-sm">
          <thead>
            <tr className="border-b border-[#E5DFCF] bg-[#FDFBF7]">
              <th className="w-10 py-3.5 pl-4 pr-1 text-center">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={(e) =>
                    onToggleSelectAllVisible(filteredIds, e.target.checked)
                  }
                  aria-label="Select all customers"
                  className="size-4 cursor-pointer rounded border-[#C8C0AE] accent-[#063D2E]"
                />
              </th>
              <th className="py-3.5 pl-2 pr-3">
                <SortableHeader
                  label="Customer"
                  field="fullName"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSortChange}
                />
              </th>
              <th className="px-3 py-3.5 text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Customer ID
              </th>
              <th className="px-3 py-3.5 text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Location
              </th>
              <th className="px-3 py-3.5 text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Contact
              </th>
              <th className="px-3 py-3.5 text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Birthday
              </th>
              <th className="px-3 py-3.5 text-center">
                <SortableHeader
                  label="Visits"
                  field="totalVisits"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSortChange}
                  align="center"
                />
              </th>
              <th className="px-3 py-3.5 text-center">
                <SortableHeader
                  label="Stamps"
                  field="totalStampsEarned"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSortChange}
                  align="center"
                />
              </th>
              <th className="px-3 py-3.5 text-center">
                <SortableHeader
                  label="Rewards"
                  field="availableRewards"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSortChange}
                  align="center"
                />
              </th>
              <th className="px-3 py-3.5">
                <SortableHeader
                  label="Last Visit"
                  field="lastVisitDate"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSortChange}
                />
              </th>
              <th className="px-3 py-3.5 text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Status
              </th>
              <th className="px-2 py-3.5 text-center text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                WhatsApp
              </th>
              <th className="py-3.5 pl-2 pr-5 text-right text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EFEADE]">
            {paginated.map((customer) => {
              const badge = STATUS_BADGE[customer.status]
              const profileHref = `${ROUTES.admin.customers}/${customer.id}`
              const isSelected = selectedIds.has(customer.id)
              return (
                <tr
                  key={customer.id}
                  onClick={() => router.push(profileHref)}
                  className={cn(
                    "group cursor-pointer transition-colors hover:bg-[#FDFBF7]",
                    isSelected && "bg-[#E7F3EE]/45"
                  )}
                >
                  <td
                    className="w-10 py-3.5 pl-4 pr-1 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelect(customer.id)}
                      aria-label={`Select ${customer.fullName}`}
                      className="size-4 cursor-pointer rounded border-[#C8C0AE] accent-[#063D2E]"
                    />
                  </td>
                  <td className="py-3.5 pl-2 pr-3">
                    <div className="flex items-center gap-3">
                      <Avatar size="sm" className="size-9 shrink-0">
                        <AvatarFallback className="bg-[#063D2E] text-xs font-semibold text-[#D9AD52]">
                          {getCustomerInitials(customer.fullName)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <Link
                          href={profileHref}
                          onClick={(e) => e.stopPropagation()}
                          className="block truncate font-semibold text-[#1C2321] transition-colors group-hover:text-[#063D2E]"
                        >
                          {customer.fullName}
                        </Link>
                        <p className="text-[11px] text-[#7A847F]">
                          {customer.tier} Tier · Joined{" "}
                          {formatIsoDate(customer.registrationDate)}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <span className="rounded-lg border border-[#E5DFCF] bg-[#F8F5EC] px-2 py-1 font-mono text-xs font-semibold text-[#063D2E]">
                      {customer.customerId}
                    </span>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap" data-testid={`customer-location-${customer.id}`}>
                    {(() => {
                      const homeLoc = getCustomerHomeLocationLabel(customer)
                      const toneClass =
                        homeLoc === "MANHAR"
                          ? "border-[#063D2E]/25 bg-[#E7F3EE] text-[#063D2E]"
                          : homeLoc === "Visakhapatnam"
                            ? "border-[#142B4A]/25 bg-[#EEF2F7] text-[#142B4A]"
                            : "border-[#D6B15E]/55 bg-[#FBF4E4] text-[#0D1F36]"
                      return (
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            toneClass
                          )}
                        >
                          {homeLoc}
                        </span>
                      )
                    })()}
                  </td>

                  <td className="px-3 py-3.5">
                    <p className="whitespace-nowrap text-xs font-medium text-[#1C2321]">
                      {customer.phone}
                    </p>
                    <p className="max-w-[190px] truncate text-[11px] text-[#5B6662]">
                      {customer.email}
                    </p>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap text-xs text-[#5B6662]">
                    {formatBirthday(customer.birthday)}
                  </td>

                  <td className="px-3 py-3.5 text-center font-semibold text-[#1C2321] tabular-nums">
                    {customer.totalVisits}
                  </td>

                  <td className="px-3 py-3.5 text-center">
                    <div className="inline-flex flex-col items-center">
                      <span className="text-xs font-semibold text-[#063D2E] tabular-nums">
                        {customer.currentStamps}/{customer.stampsPerCard}
                      </span>
                      <span className="text-[10px] text-[#7A847F] tabular-nums">
                        {customer.totalStampsEarned} total
                      </span>
                    </div>
                  </td>

                  <td className="px-3 py-3.5 text-center">
                    <span
                      className={cn(
                        "inline-flex min-w-7 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                        customer.availableRewards > 0
                          ? "bg-[#F3E8CE] text-[#022B20]"
                          : "bg-[#EFEADE] text-[#7A847F]"
                      )}
                    >
                      {customer.availableRewards}
                    </span>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap text-xs text-[#5B6662]">
                    {formatIsoDate(customer.lastVisitDate)}
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <StatusBadge tone={badge.tone}>
                      {customer.isMembershipActive === false
                        ? "Inactive (6m+)"
                        : badge.label}
                    </StatusBadge>
                  </td>

                  <td
                    className="px-2 py-3.5 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => onWhatsAppCustomer(customer)}
                      aria-label={`Message ${customer.fullName} on WhatsApp`}
                      title={`Message ${customer.fullName} on WhatsApp`}
                      className="rounded-xl text-[#128C7E] hover:bg-[#128C7E]/12 hover:text-[#0E7468]"
                    >
                      <MessageCircle className="size-4.5" />
                    </Button>
                  </td>

                  <td
                    className="py-3.5 pl-2 pr-5 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${customer.fullName}`}
                          />
                        }
                      >
                        <MoreHorizontal className="size-4 text-[#5B6662]" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-44 rounded-xl border border-[#E5DFCF] bg-white p-1 shadow-vastra"
                      >
                        <DropdownMenuItem
                          onClick={() => router.push(profileHref)}
                          className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium"
                        >
                          <Eye className="size-3.5 text-[#063D2E]" />
                          <span>View Profile</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onEdit(customer)}
                          className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium"
                        >
                          <Pencil className="size-3.5 text-[#5B6662]" />
                          <span>Edit Customer</span>
                        </DropdownMenuItem>
                        {canDelete && (
                          <>
                            <DropdownMenuSeparator className="bg-[#EFEADE]" />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => onDelete(customer)}
                              className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium"
                            >
                              <Trash2 className="size-3.5" />
                              <span>Delete Customer</span>
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List Layout */}
      <div className="divide-y divide-[#EFEADE] md:hidden">
        {paginated.map((customer) => {
          const badge = STATUS_BADGE[customer.status]
          const profileHref = `${ROUTES.admin.customers}/${customer.id}`
          const isSelected = selectedIds.has(customer.id)
          return (
            <div
              key={customer.id}
              className={cn("space-y-3 p-4", isSelected && "bg-[#E7F3EE]/40")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(customer.id)}
                    aria-label={`Select ${customer.fullName}`}
                    className="size-4 shrink-0 cursor-pointer rounded border-[#C8C0AE] accent-[#063D2E]"
                  />
                  <Link
                    href={profileHref}
                    className="flex min-w-0 items-center gap-3"
                  >
                    <Avatar size="sm" className="size-10 shrink-0">
                      <AvatarFallback className="bg-[#063D2E] text-xs font-semibold text-[#D9AD52]">
                        {getCustomerInitials(customer.fullName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#1C2321]">
                        {customer.fullName}
                      </p>
                      <p className="font-mono text-xs text-[#063D2E]">
                        {customer.customerId}
                      </p>
                    </div>
                  </Link>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <StatusBadge tone={badge.tone}>
                    {customer.isMembershipActive === false
                      ? "Inactive"
                      : badge.label}
                  </StatusBadge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onWhatsAppCustomer(customer)}
                    aria-label={`Message ${customer.fullName} on WhatsApp`}
                    className="rounded-lg text-[#128C7E] hover:bg-[#128C7E]/12"
                  >
                    <MessageCircle className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FDFBF7] p-3 text-xs">
                <div>
                  <p className="text-[10px] text-[#7A847F] uppercase">Location</p>
                  <p className="mt-0.5 font-semibold text-[#1C2321]">
                    {getCustomerHomeLocationLabel(customer)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#7A847F] uppercase">Phone</p>
                  <p className="mt-0.5 font-medium text-[#1C2321]">
                    {customer.phone}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#7A847F] uppercase">Birthday</p>
                  <p className="mt-0.5 font-medium text-[#1C2321]">
                    {formatBirthday(customer.birthday)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#7A847F] uppercase">
                    Visits / Stamps
                  </p>
                  <p className="mt-0.5 font-medium text-[#063D2E]">
                    {customer.totalVisits} visits · {customer.currentStamps}/
                    {customer.stampsPerCard} stamps
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#7A847F] uppercase">
                    Last Visit
                  </p>
                  <p className="mt-0.5 font-medium text-[#1C2321]">
                    {formatIsoDate(customer.lastVisitDate)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <Link
                  href={profileHref}
                  className="text-xs font-semibold text-[#063D2E] underline-offset-4 hover:underline"
                >
                  Open Full Profile →
                </Link>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onEdit(customer)}
                  >
                    <Pencil className="size-3" />
                    Edit
                  </Button>
                  {canDelete && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="xs"
                      onClick={() => onDelete(customer)}
                    >
                      <Trash2 className="size-3" />
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col items-center justify-between gap-3 border-t border-[#E5DFCF] bg-[#FDFBF7] px-5 py-3.5 text-xs sm:flex-row">
        <div className="flex items-center gap-3 text-[#5B6662]">
          <span className="tabular-nums">
            Showing <strong className="text-[#1C2321]">{rangeStart}</strong>–
            <strong className="text-[#1C2321]">{rangeEnd}</strong> of{" "}
            <strong className="text-[#1C2321]">{customers.length}</strong>{" "}
            customers
          </span>

          <label className="hidden items-center gap-1.5 sm:inline-flex">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-[#DDD6C5] bg-white px-2 py-1 text-xs font-medium text-[#1C2321] focus:border-[#063D2E] focus:outline-none"
              aria-label="Rows per page"
            >
              <option value={6}>6</option>
              <option value={8}>8</option>
              <option value={12}>12</option>
              <option value={20}>20</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft className="size-3.5" />
            <span>Prev</span>
          </Button>

          {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((page) => (
            <button
              key={page}
              type="button"
              onClick={() => onPageChange(page)}
              className={cn(
                "flex size-7 cursor-pointer items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-colors",
                page === safePage
                  ? "bg-[#063D2E] text-[#F8F5EC]"
                  : "text-[#5B6662] hover:bg-[#EFEADE] hover:text-[#063D2E]"
              )}
              aria-current={page === safePage ? "page" : undefined}
            >
              {page}
            </button>
          ))}

          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
          >
            <span>Next</span>
            <ChevronRight className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}
