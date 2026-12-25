"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import {
  AlertCircle,
  MessageCircle,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { CustomerSummaryCards } from "@/components/admin/customers/customer-summary-cards"
import { CustomerSegmentPills } from "@/components/admin/customers/customer-segment-pills"
import { CustomerFiltersBar } from "@/components/admin/customers/customer-filters-bar"
import {
  CustomerTable,
  type CustomerSortField,
  type SortDirection,
} from "@/components/admin/customers/customer-table"
import { CustomerFormModal } from "@/components/admin/customers/customer-form-modal"
import { DeleteCustomerModal } from "@/components/admin/customers/delete-customer-modal"
import { UpgradeRequestsPanel } from "@/components/admin/customers/upgrade-requests-panel"
import { PendingRegistrationsPanel } from "@/components/admin/customers/pending-registrations-panel"
import { WhatsAppMessagingModal } from "@/components/admin/customers/whatsapp-messaging-modal"
import { useCustomers } from "@/hooks/use-customers"
import { useStoreAuth } from "@/hooks/use-auth"
import { useAdminRegistrationNotifications } from "@/hooks/use-admin-registration-notifications"
import {
  getCustomerHomeLocationLabel,
  matchesCustomerSegment,
  matchesRegistrationFilter,
  type RegistrationDateFilter,
} from "@/lib/customer-utils"
import { BRAND } from "@/constants/brand"
import { vastraToast } from "@/lib/toast"
import type {
  Customer,
  CustomerSegment,
  CustomerStatus,
} from "@/types/customer"

export function CustomersManagementView() {
  const { user, activeScope } = useStoreAuth()
  const searchParams = useSearchParams()
  const { pendingCount: pendingRegistrationCount } =
    useAdminRegistrationNotifications()
  const {
    customers,
    isLoading,
    error,
    refresh,
    addCustomer,
    updateCustomer,
    deleteCustomer,
  } = useCustomers()

  const requestedTab = searchParams.get("tab")
  const requestedRegId = searchParams.get("registration")
  const requestedUpgradeId = searchParams.get("upgrade")

  const urlTab: "directory" | "pending-registrations" =
    requestedTab === "pending-registrations" || requestedRegId
      ? "pending-registrations"
      : "directory"
  const urlKey = `${requestedTab ?? ""}|${requestedRegId ?? ""}|${requestedUpgradeId ?? ""}`

  const [tabOverride, setTabOverride] = React.useState<{
    urlKey: string
    tab: "directory" | "pending-registrations"
  } | null>(null)

  const activeViewTab =
    tabOverride && tabOverride.urlKey === urlKey ? tabOverride.tab : urlTab

  const setActiveViewTab = React.useCallback(
    (tab: "directory" | "pending-registrations") => {
      setTabOverride({ urlKey, tab })
    },
    [urlKey]
  )

  const [segment, setSegment] = React.useState<CustomerSegment>("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<"all" | CustomerStatus>("all")
  const [registrationFilter, setRegistrationFilter] =
    React.useState<RegistrationDateFilter>("all")
  const [sortField, setSortField] =
    React.useState<CustomerSortField>("lastVisitDate")
  const [sortDirection, setSortDirection] = React.useState<SortDirection>("desc")
  const [currentPage, setCurrentPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(8)

  // Modal & WhatsApp selection states
  const [addOpen, setAddOpen] = React.useState(false)
  const [editingCustomer, setEditingCustomer] = React.useState<Customer | null>(null)
  const [deletingCustomer, setDeletingCustomer] = React.useState<Customer | null>(null)
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [whatsappTargets, setWhatsappTargets] = React.useState<Customer[]>([])
  const [whatsappOpen, setWhatsappOpen] = React.useState(false)

  const handleToggleSelect = React.useCallback((customerId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(customerId)) next.delete(customerId)
      else next.add(customerId)
      return next
    })
  }, [])

  const handleToggleSelectAllVisible = React.useCallback(
    (visibleIds: string[], selectAll: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        if (selectAll) {
          for (const id of visibleIds) next.add(id)
        } else {
          for (const id of visibleIds) next.delete(id)
        }
        return next
      })
    },
    []
  )

  const handleClearSelection = React.useCallback(() => {
    setSelectedIds(new Set())
  }, [])

  const selectedCustomers = React.useMemo(
    () => customers.filter((c) => selectedIds.has(c.id)),
    [customers, selectedIds]
  )

  const handleOpenWhatsAppSingle = React.useCallback((customer: Customer) => {
    setWhatsappTargets([customer])
    setWhatsappOpen(true)
  }, [])

  const handleOpenWhatsAppBulk = React.useCallback(() => {
    if (selectedCustomers.length === 0) return
    setWhatsappTargets(selectedCustomers)
    setWhatsappOpen(true)
  }, [selectedCustomers])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const filteredAndSorted = React.useMemo(() => {
    const filtered = customers.filter((customer) => {
      if (!matchesCustomerSegment(customer, segment)) return false
      if (statusFilter !== "all" && customer.status !== statusFilter) return false
      if (!matchesRegistrationFilter(customer.registrationDate, registrationFilter)) {
        return false
      }
      if (normalizedQuery) {
        const hayName = customer.fullName.toLowerCase()
        const hayPhone = customer.phone.toLowerCase().replace(/\s+/g, "")
        const hayId = customer.customerId.toLowerCase()
        const hayEmail = customer.email.toLowerCase()
        const hayLocation = getCustomerHomeLocationLabel(customer).toLowerCase()
        const hayLocationShort = (customer.locationShortName ?? "").toLowerCase()
        const cleanQuery = normalizedQuery.replace(/\s+/g, "")
        if (
          !hayName.includes(normalizedQuery) &&
          !hayPhone.includes(cleanQuery) &&
          !hayId.includes(normalizedQuery) &&
          !hayEmail.includes(normalizedQuery) &&
          !hayLocation.includes(normalizedQuery) &&
          !hayLocationShort.includes(normalizedQuery)
        ) {
          return false
        }
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      const dir = sortDirection === "asc" ? 1 : -1
      switch (sortField) {
        case "fullName":
          return a.fullName.localeCompare(b.fullName) * dir
        case "totalVisits":
          return (a.totalVisits - b.totalVisits) * dir
        case "totalStampsEarned":
          return (a.totalStampsEarned - b.totalStampsEarned) * dir
        case "availableRewards":
          return (a.availableRewards - b.availableRewards) * dir
        case "lastVisitDate":
          return a.lastVisitDate.localeCompare(b.lastVisitDate) * dir
        case "registrationDate":
          return a.registrationDate.localeCompare(b.registrationDate) * dir
        default:
          return 0
      }
    })
  }, [
    customers,
    segment,
    statusFilter,
    registrationFilter,
    normalizedQuery,
    sortField,
    sortDirection,
  ])

  const hasActiveFilters =
    segment !== "all" ||
    statusFilter !== "all" ||
    registrationFilter !== "all" ||
    searchQuery.trim().length > 0

  const handleSortChange = (field: CustomerSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
    } else {
      setSortField(field)
      setSortDirection(field === "fullName" ? "asc" : "desc")
    }
    setCurrentPage(1)
  }

  const handleResetAll = () => {
    setSegment("all")
    setSearchQuery("")
    setStatusFilter("all")
    setRegistrationFilter("all")
    setCurrentPage(1)
  }

  const handleConfirmDelete = async (customer: Customer) => {
    const res = await deleteCustomer(customer.id)
    if (res.ok) {
      vastraToast.success(
        "Customer permanently deleted",
        `${customer.fullName} (${customer.customerId}) and their account credentials were permanently deleted.`
      )
    } else if (res.alreadyDeleted) {
      vastraToast.info(
        "Already deleted",
        res.error || "This customer account was already permanently deleted."
      )
    } else {
      vastraToast.error(
        "Deletion failed",
        res.error || "Only Store Administrators can permanently delete customer accounts."
      )
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${BRAND.name} Atelier Circle · Patron Directory`}
        title="Customer Management"
        description="Search, segment, register, and manage MANHAR flagship loyalty members."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading}
              onClick={() => void refresh()}
              className="rounded-xl"
            >
              <RefreshCw
                className={`size-3.5 text-[#5B6662] ${isLoading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              type="button"
              size="default"
              data-testid="add-customer-button"
              onClick={() => setAddOpen(true)}
              className="rounded-xl"
            >
              <UserPlus className="size-4" />
              <span>Add Customer</span>
            </Button>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-xs text-destructive"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            {error}
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void refresh()}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Section 1: Summary KPI Cards */}
      <CustomerSummaryCards customers={customers} />

      {/* Admin View Switcher: Customer Directory vs Pending Registrations */}
      {user.role === "admin" && (
        <div
          role="tablist"
          aria-label="Customer management views"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5DFCF] bg-white p-1.5 shadow-vastra-sm"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeViewTab === "directory"}
            onClick={() => setActiveViewTab("directory")}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              activeViewTab === "directory"
                ? "bg-[#063D2E] text-[#F8F5EC]"
                : "text-[#1C2321] hover:bg-[#F8F5EC]"
            }`}
          >
            <Users className="size-3.5" />
            <span>Active Customer Directory ({customers.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="tab-pending-registrations"
            aria-selected={activeViewTab === "pending-registrations"}
            onClick={() => setActiveViewTab("pending-registrations")}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              activeViewTab === "pending-registrations"
                ? "bg-[#063D2E] text-[#F8F5EC]"
                : "text-[#1C2321] hover:bg-[#F8F5EC]"
            }`}
          >
            <UserCheck className="size-3.5" />
            <span>Pending Registrations</span>
            {pendingRegistrationCount > 0 && (
              <span
                data-testid="pending-registrations-tab-count"
                className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  activeViewTab === "pending-registrations"
                    ? "bg-[#D9AD52] text-[#022B20]"
                    : "bg-[#D9AD52]/25 text-[#6F4E0E]"
                }`}
              >
                {pendingRegistrationCount}
              </span>
            )}
          </button>
        </div>
      )}

      {user.role === "admin" && activeViewTab === "pending-registrations" ? (
        <PendingRegistrationsPanel />
      ) : (
        <>
          {/* Admin-Only Membership Upgrade Payment Requests (PhonePe UPI + WhatsApp) */}
          {user.role === "admin" && <UpgradeRequestsPanel />}

          {/* Section 7: Customer Segmentation */}
          <CustomerSegmentPills
            customers={customers}
            activeSegment={segment}
            onSelectSegment={(next) => {
              setSegment(next)
              setCurrentPage(1)
            }}
          />

          {/* Section 2: Search & Filter Controls */}
          <CustomerFiltersBar
            searchQuery={searchQuery}
            statusFilter={statusFilter}
            registrationFilter={registrationFilter}
            hasActiveFilters={hasActiveFilters}
            businessTheme={activeScope === "MANHAR" ? "manhar" : "attach"}
            onSearchChange={(q) => {
              setSearchQuery(q)
              setCurrentPage(1)
            }}
            onStatusChange={(s) => {
              setStatusFilter(s)
              setCurrentPage(1)
            }}
            onRegistrationFilterChange={(f) => {
              setRegistrationFilter(f)
              setCurrentPage(1)
            }}
            onResetAll={handleResetAll}
            onAddCustomer={() => setAddOpen(true)}
          />

          {/* Bulk WhatsApp Selection Action Bar */}
          {selectedCustomers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#128C7E]/35 bg-[#E7F3EE] px-4 py-3 text-xs shadow-vastra-sm">
              <div className="flex items-center gap-2.5 text-[#022B20]">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#063D2E] font-mono text-[11px] font-bold text-[#D9AD52]">
                  {selectedCustomers.length}
                </span>
                <span className="font-semibold">
                  {selectedCustomers.length}{" "}
                  {selectedCustomers.length === 1 ? "customer" : "customers"}{" "}
                  selected
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleOpenWhatsAppBulk}
                  className="rounded-xl bg-[#128C7E] text-white hover:bg-[#0E7468]"
                >
                  <MessageCircle className="size-3.5" />
                  <span>Message Selected on WhatsApp</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClearSelection}
                  className="rounded-xl"
                >
                  <X className="size-3.5" />
                  <span>Deselect All</span>
                </Button>
              </div>
            </div>
          )}

          {/* Section 2: Sortable & Paginated Table */}
          <CustomerTable
            customers={filteredAndSorted}
            totalUnfilteredCount={customers.length}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onToggleSelectAllVisible={handleToggleSelectAllVisible}
            onWhatsAppCustomer={handleOpenWhatsAppSingle}
            sortField={sortField}
            sortDirection={sortDirection}
            currentPage={currentPage}
            pageSize={pageSize}
            hasActiveFilters={hasActiveFilters}
            onSortChange={handleSortChange}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size)
              setCurrentPage(1)
            }}
            onEdit={(c) => setEditingCustomer(c)}
            onDelete={(c) => {
              if (user.role === "admin") setDeletingCustomer(c)
            }}
            canDelete={user.role === "admin"}
            onResetFilters={handleResetAll}
            onAddCustomer={() => setAddOpen(true)}
          />
        </>
      )}

      {/* Add Customer Modal */}
      <CustomerFormModal
        open={addOpen}
        onOpenChange={setAddOpen}
        mode="add"
        onSubmitAdd={addCustomer}
      />

      {/* Edit Customer Modal */}
      <CustomerFormModal
        open={Boolean(editingCustomer)}
        onOpenChange={(open) => {
          if (!open) setEditingCustomer(null)
        }}
        mode="edit"
        customer={editingCustomer}
        onSubmitEdit={updateCustomer}
      />

      {/* Delete Customer Confirmation Modal — Super Admin Only */}
      {user.role === "admin" && (
        <DeleteCustomerModal
          customer={deletingCustomer}
          open={Boolean(deletingCustomer)}
          onOpenChange={(open) => {
            if (!open) setDeletingCustomer(null)
          }}
          onConfirmDelete={handleConfirmDelete}
        />
      )}

      {/* Individual & Bulk WhatsApp Messaging Queue Modal */}
      <WhatsAppMessagingModal
        open={whatsappOpen}
        onOpenChange={setWhatsappOpen}
        customers={whatsappTargets}
      />
    </div>
  )
}
