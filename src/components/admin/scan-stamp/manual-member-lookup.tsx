"use client"

import * as React from "react"
import { KeyRound, Search } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

interface ManualMemberLookupProps {
  onSubmitMembershipId: (rawInput: string) => void
  manualError: string | null
  onClearError: () => void
}

export function ManualMemberLookup({
  onSubmitMembershipId,
  manualError,
  onClearError,
}: ManualMemberLookupProps) {
  const [value, setValue] = React.useState("")

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSubmitMembershipId(value)
  }

  return (
    <SurfaceCard tone="white" padding="md" className="space-y-3.5">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] text-[#063D2E]">
          <KeyRound className="size-4" />
        </span>
        <div>
          <h3 className="font-serif text-base font-semibold text-[#1C2321]">
            Manual Membership ID Fallback
          </h3>
          <p className="text-xs text-[#5B6662]">
            Enter a patron&apos;s Membership ID (e.g. <span className="font-mono font-semibold text-[#063D2E]">VST-1042</span>) if camera scanning is unavailable.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#5B6662]" />
          <Input
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              if (manualError) onClearError()
            }}
            placeholder="VST-1042 or vastra:member:VST-1042"
            aria-label="Customer Membership ID"
            aria-invalid={Boolean(manualError)}
            className="pl-10 font-mono text-sm uppercase placeholder:font-sans placeholder:normal-case"
          />
        </div>
        <Button type="submit" variant="default" className="h-10.5 rounded-xl px-5">
          Verify Member
        </Button>
      </form>

      {manualError && (
        <p className="text-xs font-medium text-destructive" role="alert">
          {manualError}
        </p>
      )}
    </SurfaceCard>
  )
}
