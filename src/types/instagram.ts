export type InstagramContentType = "reel" | "post"

export type InstagramUpdateStatus = "draft" | "published"

export interface InstagramUpdate {
  id: string
  title: string
  caption: string
  instagramUrl: string
  contentType: InstagramContentType
  thumbnailUrl?: string
  videoPreviewUrl?: string
  videoPreviewObjectKey?: string
  videoPreviewDurationMs?: number
  videoPreviewMimeType?: string
  videoPreviewSizeBytes?: number
  status: InstagramUpdateStatus
  publishedAt?: string
  publishedBy?: string
  publishedByUserId?: string
  notifiedCustomersCount: number
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface InstagramUpdatesSummary {
  totalUpdates: number
  publishedCount: number
  draftCount: number
  totalNotificationsSent: number
  activeCustomersCount: number
}
