export const ROUTES = {
  home: "/",
  auth: {
    login: "/login",
    signup: "/signup",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
  },
  admin: {
    dashboard: "/admin",
    customers: "/admin/customers",
    scanStamp: "/admin/scan-stamp",
    rewards: "/admin/rewards",
    campaigns: "/admin/campaigns",
    notifications: "/admin/notifications",
    reports: "/admin/reports",
    settings: "/admin/settings",
  },
  customer: {
    welcome: "/customer",
    login: "/customer/login",
    signup: "/customer/signup",
    home: "/customer/home",
    card: "/customer/card",
    rewards: "/customer/rewards",
    notifications: "/customer/notifications",
    profile: "/customer/profile",
  },
} as const
