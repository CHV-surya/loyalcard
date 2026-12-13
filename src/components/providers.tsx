"use client"

import * as React from "react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { StoreAuthProvider } from "@/hooks/use-auth"
import { CustomerAuthProvider } from "@/hooks/use-customer-auth"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <StoreAuthProvider>
        <CustomerAuthProvider>
          {children}
          <Toaster />
        </CustomerAuthProvider>
      </StoreAuthProvider>
    </TooltipProvider>
  )
}
