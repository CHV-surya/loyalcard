import type { LucideIcon } from "lucide-react"

export interface NavItem {
  title: string
  href: string
  icon: LucideIcon
  description?: string
  badge?: string
  adminOnly?: boolean
}

export interface BottomNavItem {
  title: string
  href: string
  icon: LucideIcon
}
