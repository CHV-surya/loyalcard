import type { CustomerUser, StoreRole, StoreUser } from "@/types/auth"

export const MOCK_STORE_USERS: Record<StoreRole, StoreUser> = {
  admin: {
    id: "usr-admin-01",
    name: "Meera Deshmukh",
    email: "meera@vastraatelier.in",
    role: "admin",
    designation: "Store Owner & Creative Director",
    phone: "+91 98450 22190",
    avatarInitials: "MD",
    joinedAt: "Jan 2024",
  },
  staff: {
    id: "usr-staff-01",
    name: "Rohan Kulkarni",
    email: "rohan@vastraatelier.in",
    role: "staff",
    designation: "Senior Style Associate",
    phone: "+91 98451 67812",
    avatarInitials: "RK",
    joinedAt: "Aug 2024",
  },
}

/**
 * Aligned directly with Phase 3 primary patron record (`cust-1042` / `VST-1042`)
 * so Admin and Customer interfaces share one consistent member identity.
 */
export const MOCK_CUSTOMER_USER: CustomerUser = {
  id: "cust-1042",
  memberCode: "VST-1042",
  name: "Ananya Sharma",
  email: "ananya.sharma@example.com",
  phone: "+91 98801 44521",
  tier: "Platinum",
  avatarInitials: "AS",
  memberSince: "18 Oct 2024",
  birthday: "1992-11-14",
  preferredStyle: "Handloom Silks & Festive Pret",
}
