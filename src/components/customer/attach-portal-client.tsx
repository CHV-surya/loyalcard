"use client"

import * as React from "react"
import { CheckCircle2, MapPin } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { CustomerLoginForm } from "@/components/customer/customer-login-form"
import { CustomerSignupForm } from "@/components/customer/customer-signup-form"
import { ATTACH_LOCATIONS_PRESET } from "@/constants/businesses"
import { cn } from "@/lib/utils"

export function AttachPortalClient() {
  const [selectedLocation, setSelectedLocation] = React.useState<string>("")
  const [mode, setMode] = React.useState<"login" | "signup">("login")

  const activeLocationObj = ATTACH_LOCATIONS_PRESET.find(
    (loc) => loc.code === selectedLocation
  )

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-[#F8F5EC] shadow-vastra-lg">
      {/* ATTACH Forest Green Header Banner */}
      <div className="bg-[#063D2E] px-5 pt-7 pb-10 text-[#F8F5EC]">
        <VastraLogo
          variant="light"
          size="md"
          showTagline
          brandName="ATTACH"
          brandSubtitle="Loyalty Club"
        />
        <h1 className="mt-4 font-serif text-2xl font-semibold">
          {mode === "login" ? "Welcome to ATTACH" : "Join ATTACH Loyalty"}
        </h1>
        <p className="mt-1 text-xs text-[#F8F5EC]/75">
          Select your store location below to sign in or create your ATTACH
          digital membership card.
        </p>
      </div>

      {/* Elevated Portal Card */}
      <div className="-mt-5 flex-1 space-y-4 rounded-t-[26px] bg-[#F8F5EC] px-5 pt-5 pb-8">
        {/* Step 1: Mandatory Location Selector (Vizag | Bobbili) */}
        <div className="space-y-2.5 rounded-2xl border border-[#E5DFCF] bg-white p-4 shadow-vastra-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1C2321]">
              <MapPin className="size-3.5 text-[#063D2E]" />
              <span>Select Your ATTACH Location</span>
            </p>
            <span className="text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
              Required
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Select ATTACH Location"
            className="grid grid-cols-2 gap-2.5"
          >
            {ATTACH_LOCATIONS_PRESET.map((loc) => {
              const isSelected = selectedLocation === loc.code
              return (
                <button
                  key={loc.code}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedLocation(loc.code)}
                  className={cn(
                    "relative flex cursor-pointer flex-col items-start gap-0.5 rounded-xl border-2 px-3.5 py-3 text-left transition-all",
                    isSelected
                      ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC] shadow-vastra-sm"
                      : "border-[#E5DFCF] bg-[#FDFBF7] text-[#1C2321] hover:border-[#063D2E]/45"
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="font-serif text-sm font-semibold">
                      {loc.shortName}
                    </span>
                    {isSelected && (
                      <CheckCircle2 className="size-4 shrink-0 text-[#D9AD52]" />
                    )}
                  </div>
                  <span
                    className={cn(
                      "text-[10px]",
                      isSelected ? "text-[#F8F5EC]/75" : "text-[#5B6662]"
                    )}
                  >
                    {loc.code === "VIZAG" ? "Visakhapatnam" : "ATTACH Store"}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Step 2: Login / Register Tabs + Existing Auth Forms */}
        <div className="rounded-2xl border border-[#E5DFCF] bg-white p-5 shadow-vastra-sm">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-[#EFEADE] bg-[#F8F5EC] p-1">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={cn(
                "cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors",
                mode === "login"
                  ? "bg-[#063D2E] text-[#F8F5EC] shadow-xs"
                  : "text-[#5B6662] hover:text-[#1C2321]"
              )}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={cn(
                "cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors",
                mode === "signup"
                  ? "bg-[#063D2E] text-[#F8F5EC] shadow-xs"
                  : "text-[#5B6662] hover:text-[#1C2321]"
              )}
            >
              Register
            </button>
          </div>

          {!activeLocationObj ? (
            <div className="rounded-xl border border-dashed border-[#D9AD52]/70 bg-[#FDFBF7] px-4 py-5 text-center">
              <MapPin className="mx-auto size-5 text-[#063D2E]" />
              <p className="mt-2 text-xs font-semibold text-[#1C2321]">
                Choose Vizag or Bobbili above
              </p>
              <p className="mt-1 text-[11px] text-[#5B6662]">
                Select your store location first to continue with ATTACH{" "}
                {mode === "login" ? "sign in" : "registration"}.
              </p>
            </div>
          ) : mode === "login" ? (
            <CustomerLoginForm
              businessCode="ATTACH"
              locationCode={activeLocationObj.code}
              brandDisplayName={`ATTACH (${activeLocationObj.shortName})`}
              onSwitchToSignup={() => setMode("signup")}
            />
          ) : (
            <CustomerSignupForm
              businessCode="ATTACH"
              locationCode={activeLocationObj.code}
              brandDisplayName={`ATTACH (${activeLocationObj.shortName})`}
              onSwitchToLogin={() => setMode("login")}
            />
          )}
        </div>

        <p className="text-center text-[11px] text-[#5B6662]">
          ATTACH · Vizag &amp; Bobbili Digital Loyalty Portal
        </p>
      </div>
    </div>
  )
}
