export type DateRangePreset = "today" | "7d" | "30d" | "90d" | "custom"

export interface CustomDateRange {
  from: string
  to: string
}

export type ChartGranularity = "daily" | "weekly" | "monthly"

export type KpiIconKey = "customers" | "stamps" | "rewards" | "repeat"

export interface KpiMetric {
  id: string
  title: string
  value: string
  previousComparison: string
  trendPercent: string
  trendDirection: "up" | "down"
  iconKey: KpiIconKey
  footnote: string
}

export interface VisitTrendPoint {
  label: string
  totalVisits: number
  repeatVisits: number
  newMembers: number
  stampsIssued: number
}

export interface LoyaltyStatisticsData {
  stampsIssued: number
  stampsGoal: number
  rewardsAvailable: number
  activeRewardTiers: number
  rewardsRedeemed: number
  redemptionRate: number
  nearCompletionCount: number
  nearCompletionShare: number
  averageStampsPerCard: number
}

export type RewardStatus = "active" | "popular" | "seasonal" | "paused"

export interface TopRewardMetric {
  id: string
  name: string
  category: string
  requiredStamps: number
  redemptions: number
  status: RewardStatus
  avgDaysToRedeem: number
}

export type ActivityType = "registration" | "stamp" | "reward" | "visit"

export type ActivityStatus = "completed" | "verified" | "redeemed" | "new"

export interface DashboardActivityItem {
  id: string
  customerName: string
  customerInitials: string
  memberCode: string
  type: ActivityType
  summary: string
  timestamp: string
  status: ActivityStatus
}

export type CustomerInsightTab = "active" | "near_reward" | "recent" | "inactive"

export interface CustomerInsightItem {
  id: string
  name: string
  initials: string
  memberCode: string
  tier: "Silver" | "Gold" | "Platinum"
  primaryMetric: string
  secondaryNote: string
  stampsEarned?: number
  stampsRequired?: number
  badgeText: string
}

export interface OperationalAreaBreakdown {
  scope: "MANHAR" | "ATTACH_VIZAG" | "ATTACH_BOBBILI"
  label: string
  businessCode: "MANHAR" | "ATTACH"
  customersCount: number
  stampsIssued: number
  billsCount: number
  salesInr: number
  rewardsRedeemed: number
}

export interface DashboardDataset {
  periodLabel: string
  comparisonLabel: string
  kpis: KpiMetric[]
  visitSeries: Record<ChartGranularity, VisitTrendPoint[]>
  loyaltyStats: LoyaltyStatisticsData
  topRewards: TopRewardMetric[]
  recentActivities: DashboardActivityItem[]
  insights: Record<CustomerInsightTab, CustomerInsightItem[]>
  overallBreakdown?: OperationalAreaBreakdown[]
}
