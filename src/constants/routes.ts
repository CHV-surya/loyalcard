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
    instagramUpdates: "/admin/instagram-updates",
    settings: "/admin/settings",
  },
  customer: {
    welcome: "/customer",
    login: "/customer/login",
    signup: "/customer/signup",
    home: "/customer/home",
    card: "/customer/card",
    payment: "/customer/payment",
    rewards: "/customer/rewards",
    notifications: "/customer/notifications",
    profile: "/customer/profile",
  },
} as const
