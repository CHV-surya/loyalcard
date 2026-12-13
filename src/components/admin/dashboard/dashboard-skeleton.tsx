import * as React from "react"
import { CardSkeleton } from "@/components/shared/loading-state"
import { Skeleton } from "@/components/ui/skeleton"
import { SurfaceCard } from "@/components/shared/surface-card"

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard metrics">
      {/* KPI Skeletons */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>

      {/* Chart + Loyalty Stats Skeletons */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <SurfaceCard padding="md" className="space-y-4 xl:col-span-8">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-32 bg-[#EDE8DC]" />
              <Skeleton className="h-6 w-48 bg-[#EDE8DC]" />
            </div>
            <Skeleton className="h-9 w-52 rounded-xl bg-[#EFEADE]" />
          </div>
          <Skeleton className="h-[290px] w-full rounded-xl bg-[#EFEADE]" />
        </SurfaceCard>

        <SurfaceCard padding="md" className="space-y-3 xl:col-span-4">
          <Skeleton className="h-6 w-40 bg-[#EDE8DC]" />
          <Skeleton className="h-18 w-full rounded-xl bg-[#EFEADE]" />
          <Skeleton className="h-18 w-full rounded-xl bg-[#EFEADE]" />
          <Skeleton className="h-18 w-full rounded-xl bg-[#EFEADE]" />
          <Skeleton className="h-18 w-full rounded-xl bg-[#EFEADE]" />
        </SurfaceCard>
      </div>

      {/* Rewards + Insights Skeletons */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <SurfaceCard padding="md" className="space-y-3 xl:col-span-7">
          <Skeleton className="h-6 w-36 bg-[#EDE8DC]" />
          <Skeleton className="h-56 w-full rounded-xl bg-[#EFEADE]" />
        </SurfaceCard>
        <SurfaceCard padding="md" className="space-y-3 xl:col-span-5">
          <Skeleton className="h-6 w-40 bg-[#EDE8DC]" />
          <Skeleton className="h-56 w-full rounded-xl bg-[#EFEADE]" />
        </SurfaceCard>
      </div>
    </div>
  )
}
