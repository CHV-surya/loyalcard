import * as React from "react"
import { Loader2 } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export function Spinner({
  className,
  label = "Loading",
}: {
  className?: string
  label?: string
}) {
  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <Loader2 className={cn("size-4 animate-spin text-[#063D2E]", className)} />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function LoadingState({
  title = "Loading VASTRA...",
  description = "Preparing your workspace experience.",
  className,
}: {
  title?: string
  description?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-[#E5DFCF] bg-white px-6 py-14 text-center shadow-vastra-sm",
        className
      )}
      role="status"
      aria-live="polite"
    >
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#F8F5EC] text-[#063D2E]">
        <Loader2 className="size-5 animate-spin" />
      </div>
      <p className="font-serif text-lg font-medium text-[#1C2321]">{title}</p>
      <p className="mt-1 text-sm text-[#5B6662]">{description}</p>
    </div>
  )
}

export function CardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#E5DFCF] bg-white p-5 shadow-vastra-sm space-y-4",
        className
      )}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-28 bg-[#EDE8DC]" />
        <Skeleton className="size-8 rounded-lg bg-[#EDE8DC]" />
      </div>
      <Skeleton className="h-7 w-24 bg-[#EDE8DC]" />
      <Skeleton className="h-3.5 w-44 bg-[#EFEADE]" />
    </div>
  )
}
