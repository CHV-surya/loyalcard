export type PushPlatform = "android" | "ios" | "desktop" | "unknown"

export interface PushSubscriptionDeviceDto {
  id: string
  deviceLabel: string
  platform: PushPlatform
  status: "active" | "revoked"
  createdAt: string
  lastSuccessAt: string | null
}

export interface PushStatusResponse {
  configured: boolean
  configError?: string | null
  vapidPublicKey: string | null
  pushEnabled: boolean
  activeDeviceCount: number
  endpointHashes: string[]
  devices: PushSubscriptionDeviceDto[]
}

export interface PushPayload {
  title: string
  body: string
  icon: string
  badge: string
  image?: string
  tag: string
  data: {
    url: string
    notificationId?: string
    category?: string
  }
}

export interface PushDispatchSummary {
  configured: boolean
  attempted: number
  sent: number
  failed: number
  expiredRemoved: number
  skippedByPreference: number
  skippedDuplicate: number
}
