import {
  LayoutDashboard,
  Users,
  QrCode,
  Gift,
  Megaphone,
  Camera,
  Bell,
  BarChart3,
  Settings,
  Home,
  CreditCard,
  Award,
  User,
  Wallet,
} from "lucide-react"
import { ROUTES } from "./routes"
import type { BottomNavItem, NavItem } from "@/types/navigation"

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    title: "Dashboard",
    href: ROUTES.admin.dashboard,
    icon: LayoutDashboard,
    description: "Store loyalty pulse and daily summary",
  },
  {
    title: "Scan & Stamp",
    href: ROUTES.admin.scanStamp,
    icon: QrCode,
    description: "Scan patron QR, process bills, and apply rewards",
  },
  {
    title: "Customers",
    href: ROUTES.admin.customers,
    icon: Users,
    description: "Manage MANHAR loyalty members",
  },
  {
    title: "Rewards",
    href: ROUTES.admin.rewards,
    icon: Gift,
    description: "Configure perks, milestones, and redemptions",
  },
  {
    title: "Campaigns",
    href: ROUTES.admin.campaigns,
    icon: Megaphone,
    description: "Seasonal retention offers and VIP drives",
    adminOnly: true,
  },
  {
    title: "Instagram Updates",
    href: ROUTES.admin.instagramUpdates,
    icon: Camera,
    description: "Share new Reels & Posts and notify active patrons",
    adminOnly: true,
  },
  {
    title: "Notifications",
    href: ROUTES.admin.notifications,
    icon: Bell,
    description: "Personalized member messages and alerts",
    adminOnly: true,
  },
  {
    title: "Reports",
    href: ROUTES.admin.reports,
    icon: BarChart3,
    description: "Repeat visit trends and reward performance",
    adminOnly: true,
  },
  {
    title: "Store Settings",
    href: ROUTES.admin.settings,
    icon: Settings,
    description: "MANHAR boutique details, roles, and stamp rules",
    adminOnly: true,
  },
]

export const CUSTOMER_BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  {
    title: "Home",
    href: ROUTES.customer.home,
    icon: Home,
  },
  {
    title: "My Card",
    href: ROUTES.customer.card,
    icon: CreditCard,
  },
  {
    title: "Payment",
    href: ROUTES.customer.payment,
    icon: Wallet,
  },
  {
    title: "Rewards",
    href: ROUTES.customer.rewards,
    icon: Award,
  },
  {
    title: "Profile",
    href: ROUTES.customer.profile,
    icon: User,
  },
]

export function getAdminPageMeta(pathname: string): {
  title: string
  description: string
} {
  if (
    pathname.startsWith(`${ROUTES.admin.customers}/`) &&
    pathname.length > `${ROUTES.admin.customers}/`.length
  ) {
    return {
      title: "Customer Profile",
      description: "Detailed patron profile, loyalty progress, and visit history",
    }
  }

  const matched = ADMIN_NAV_ITEMS.find((item) =>
    item.href === ROUTES.admin.dashboard
      ? pathname === ROUTES.admin.dashboard
      : pathname.startsWith(item.href)
  )

  return {
    title: matched?.title ?? "Store Portal",
    description: matched?.description ?? "MANHAR Digital Loyalty Platform",
  }
}
