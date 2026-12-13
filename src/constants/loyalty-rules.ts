/**
 * Configurable MANHAR loyalty stamp rules (prototype defaults).
 * Kept centralized so future store settings can adjust thresholds cleanly.
 */
export const VASTRA_STAMP_RULES = {
  stampsPerQualifyingPurchase: 1,
  defaultStampsThreshold: 8,
  completionRewardTitle: "1 Free Signature Linen Shirt",
  qrPrefix: "vastra:member:",
  duplicateCooldownSeconds: 45,
} as const
