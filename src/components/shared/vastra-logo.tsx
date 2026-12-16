import * as React from "react"
import { cn } from "@/lib/utils"
import { BRAND } from "@/constants/brand"

interface VastraLogoProps {
  variant?: "dark" | "light" | "gold"
  size?: "sm" | "md" | "lg"
  showTagline?: boolean
  iconOnly?: boolean
  className?: string
}

export function VastraLogo({
  variant = "dark",
  size = "md",
  showTagline = false,
  iconOnly = false,
  className,
}: VastraLogoProps) {
  const iconBoxSize = {
    sm: "size-8 rounded-lg",
    md: "size-9.5 rounded-xl",
    lg: "size-12 rounded-2xl",
  }[size]

  const titleSize = {
    sm: "text-base tracking-[0.2em]",
    md: "text-lg tracking-[0.22em]",
    lg: "text-2xl tracking-[0.26em]",
  }[size]

  const taglineSize = {
    sm: "text-[9px] tracking-[0.18em]",
    md: "text-[10px] tracking-[0.2em]",
    lg: "text-xs tracking-[0.22em]",
  }[size]

  const textColor = {
    dark: "text-[#063D2E]",
    light: "text-[#F8F5EC]",
    gold: "text-[#D9AD52]",
  }[variant]

  const taglineColor = {
    dark: "text-[#5B6662]",
    light: "text-[#F8F5EC]/70",
    gold: "text-[#F8F5EC]/75",
  }[variant]

  const emblemStyle = {
    dark: "bg-[#063D2E] text-[#D9AD52] border-[#063D2E]",
    light: "bg-[#022B20] text-[#D9AD52] border-[#D9AD52]/30",
    gold: "bg-[#D9AD52]/15 text-[#D9AD52] border-[#D9AD52]/40",
  }[variant]

  return (
    <div className={cn("inline-flex items-center gap-3 select-none", className)}>
      <div
        className={cn(
          "flex shrink-0 items-center justify-center border shadow-vastra-sm",
          iconBoxSize,
          emblemStyle
        )}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 28 28"
          fill="none"
          className={cn(size === "lg" ? "size-7" : "size-5")}
        >
          <path
            d="M14 2.5L25.5 14L14 25.5L2.5 14L14 2.5Z"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeOpacity="0.55"
          />
          <path
            d="M9 18.2V10.6L14 15.2L19 10.6V18.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="7.2" r="1.2" fill="currentColor" />
        </svg>
      </div>

      {!iconOnly && (
        <div className="flex flex-col leading-none">
          <span className={cn("font-serif font-semibold uppercase", titleSize, textColor)}>
            {BRAND.name}
          </span>
          {showTagline && (
            <span className={cn("mt-1 uppercase font-medium", taglineSize, taglineColor)}>
              {BRAND.subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
