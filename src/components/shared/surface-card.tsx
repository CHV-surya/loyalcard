import * as React from "react"
import { cn } from "@/lib/utils"

interface SurfaceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg"
  hoverable?: boolean
  tone?: "white" | "ivory" | "forest"
}

export function SurfaceCard({
  padding = "md",
  hoverable = false,
  tone = "white",
  className,
  children,
  ...props
}: SurfaceCardProps) {
  const paddingStyles = {
    none: "",
    sm: "p-4",
    md: "p-5 sm:p-6",
    lg: "p-6 sm:p-8",
  }[padding]

  const toneStyles = {
    white: "bg-white text-[#1C2321] border-[#E5DFCF]",
    ivory: "bg-[#FDFBF7] text-[#1C2321] border-[#E5DFCF]",
    forest: "bg-[#063D2E] text-[#F8F5EC] border-[#063D2E]",
  }[tone]

  return (
    <div
      className={cn(
        "rounded-2xl border shadow-vastra-sm transition-all duration-200",
        paddingStyles,
        toneStyles,
        hoverable && "hover:-translate-y-0.5 hover:shadow-vastra hover:border-[#D9AD52]/50",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}
