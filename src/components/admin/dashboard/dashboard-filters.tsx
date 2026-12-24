"use client"

import * as React from "react"
import { Calendar, ChevronDown, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { VastraModal } from "@/components/shared/vastra-modal"
import { DATE_RANGE_OPTIONS } from "@/data/mock-dashboard"
import { useStoreAuth } from "@/hooks/use-auth"
import { vastraToast } from "@/lib/toast"
import type { CustomDateRange, DateRangePreset } from "@/types/dashboard"
import { cn } from "@/lib/utils"

interface DashboardFiltersProps {
  preset: DateRangePreset
  customRange: CustomDateRange
  periodLabel: string
  isRefreshing: boolean
  onSelectPreset: (preset: DateRangePreset) => void
  onApplyCustomRange: (range: CustomDateRange) => void
  onRefresh: () => void
}

export function DashboardFilters({
  preset,
  customRange,
  periodLabel,
  isRefreshing,
  onSelectPreset,
  onApplyCustomRange,
  onRefresh,
}: DashboardFiltersProps) {
  const { business } = useStoreAuth()
  const [customModalOpen, setCustomModalOpen] = React.useState(false)
  const [draftFrom, setDraftFrom] = React.useState(customRange.from)
  const [draftTo, setDraftTo] = React.useState(customRange.to)
  const [dateError, setDateError] = React.useState<string | null>(null)

  const openCustomModal = () => {
    setDraftFrom(customRange.from)
    setDraftTo(customRange.to)
    setDateError(null)
    setCustomModalOpen(true)
  }

  const handlePresetClick = (value: DateRangePreset) => {
    if (value === "custom") {
      openCustomModal()
      return
    }
    onSelectPreset(value)
  }

  const handleApplyCustom = () => {
    if (!draftFrom || !draftTo) {
      setDateError("Please select both start and end dates.")
      return
    }
    if (draftFrom > draftTo) {
      setDateError("Start date cannot be later than end date.")
      return
    }
    onApplyCustomRange({ from: draftFrom, to: draftTo })
    setCustomModalOpen(false)
    vastraToast.info(
      "Custom date range applied",
      `Showing ${business.name} metrics from ${draftFrom} to ${draftTo}.`
    )
  }

  const activeLabel =
    DATE_RANGE_OPTIONS.find((opt) => opt.value === preset)?.label ?? "Last 30 Days"

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Desktop Segmented Filter Pills */}
        <div
          className="hidden items-center rounded-xl border border-[#E5DFCF] bg-white p-1 shadow-vastra-sm md:inline-flex"
          role="group"
          aria-label="Dashboard date range"
        >
          {DATE_RANGE_OPTIONS.map((option) => {
            const active = preset === option.value
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => handlePresetClick(option.value)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150",
                  active
                    ? "bg-[#063D2E] text-[#F8F5EC] shadow-xs"
                    : "text-[#5B6662] hover:bg-[#F8F5EC] hover:text-[#063D2E]"
                )}
              >
                {option.value === "custom" && (
                  <Calendar className="size-3.5 text-[#D9AD52]" />
                )}
                <span>{option.label}</span>
              </button>
            )
          })}
        </div>

        {/* Tablet / Mobile Dropdown Filter */}
        <div className="md:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" size="sm" className="gap-2 rounded-xl" />
              }
            >
              <Calendar className="size-3.5 text-[#063D2E]" />
              <span>{activeLabel}</span>
              <ChevronDown className="size-3.5 text-[#5B6662]" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-48 rounded-xl border border-[#E5DFCF] bg-white p-1 shadow-vastra"
            >
              {DATE_RANGE_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option.value}
                  onClick={() => handlePresetClick(option.value)}
                  className={cn(
                    "cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium",
                    preset === option.value && "bg-[#F3E8CE]/70 text-[#022B20]"
                  )}
                >
                  {option.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Refresh Micro-Action */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="rounded-xl"
          title={`Active window: ${periodLabel}`}
        >
          <RefreshCw
            className={cn(
              "size-3.5 text-[#063D2E]",
              isRefreshing && "animate-spin"
            )}
          />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      {/* Custom Date Range Modal */}
      <VastraModal
        open={customModalOpen}
        onOpenChange={setCustomModalOpen}
        title="Select Custom Date Range"
        description="Filter MANHAR loyalty metrics, visits, and redemptions across a specific period."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCustomModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleApplyCustom}>
              Apply Range
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dashboard-from-date" className="text-xs font-medium">
                Start Date
              </Label>
              <Input
                id="dashboard-from-date"
                type="date"
                value={draftFrom}
                max="2026-12-13"
                onChange={(e) => {
                  setDraftFrom(e.target.value)
                  setDateError(null)
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-to-date" className="text-xs font-medium">
                End Date
              </Label>
              <Input
                id="dashboard-to-date"
                type="date"
                value={draftTo}
                max="2026-12-13"
                onChange={(e) => {
                  setDraftTo(e.target.value)
                  setDateError(null)
                }}
              />
            </div>
          </div>

          {dateError && (
            <p className="text-xs font-medium text-destructive" role="alert">
              {dateError}
            </p>
          )}

          <div className="rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-2.5 text-xs text-[#5B6662]">
            Mock store data is modeled up to <strong>13 Dec 2026</strong>.
          </div>
        </div>
      </VastraModal>
    </>
  )
}
