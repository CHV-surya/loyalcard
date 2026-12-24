import * as React from "react"
import { cn } from "@/lib/utils"
import { BRAND } from "@/constants/brand"

interface VastraLogoProps {
  variant?: "dark" | "light" | "gold"
  size?: "sm" | "md" | "lg"
  showTagline?: boolean
  iconOnly?: boolean
  brandName?: string
  brandSubtitle?: string
  className?: string
}

export function VastraLogo({
  variant = "dark",
  size = "md",
  showTagline = false,
  iconOnly = false,
  brandName,
  brandSubtitle,
  className,
}: VastraLogoProps) {
  const displayTitle = brandName?.trim() || BRAND.name
  const displaySubtitle =
    brandSubtitle !== undefined ? brandSubtitle : BRAND.subtitle
  const isAttach = displayTitle.toUpperCase() === "ATTACH"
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
    dark: isAttach ? "text-[#142B4A]" : "text-[#063D2E]",
    light: isAttach ? "text-[#FFFFFF]" : "text-[#F8F5EC]",
    gold: isAttach ? "text-[#D6B15E]" : "text-[#D9AD52]",
  }[variant]

  const taglineColor = {
    dark: isAttach ? "text-[#687386]" : "text-[#5B6662]",
    light: isAttach ? "text-white/70" : "text-[#F8F5EC]/70",
    gold: isAttach ? "text-white/75" : "text-[#F8F5EC]/75",
  }[variant]

  const emblemStyle = {
    dark: isAttach
      ? "bg-[#142B4A] text-[#D6B15E] border-[#142B4A]"
      : "bg-[#063D2E] text-[#D9AD52] border-[#063D2E]",
    light: isAttach
      ? "bg-[#142B4A] text-[#D6B15E] border-[#D6B15E]/35"
      : "bg-[#022B20] text-[#D9AD52] border-[#D9AD52]/30",
    gold: isAttach
      ? "bg-[#D6B15E]/15 text-[#D6B15E] border-[#D6B15E]/40"
      : "bg-[#D9AD52]/15 text-[#D9AD52] border-[#D9AD52]/40",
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
          {isAttach ? (
            <>
              <path
                d="M9.5 18.5L14 9.5L18.5 18.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M11.3 15.4H16.7"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </>
          ) : (
            <path
              d="M9 18.2V10.6L14 15.2L19 10.6V18.2"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <circle cx="14" cy="7.2" r="1.2" fill="currentColor" />
        </svg>
      </div>

      {!iconOnly && (
        <div className="flex flex-col leading-none">
          <span className={cn("font-serif font-semibold uppercase", titleSize, textColor)}>
            {displayTitle}
          </span>
          {showTagline && displaySubtitle && (
            <span className={cn("mt-1 uppercase font-medium", taglineSize, taglineColor)}>
              {displaySubtitle}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
