"use client"

import * as React from "react"
import { BellRing, Share, Smartphone, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SurfaceCard } from "@/components/shared/surface-card"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { usePushNotifications } from "@/hooks/use-push-notifications"
import { vastraToast } from "@/lib/toast"

interface PushPermissionBannerProps {
  compact?: boolean
}

export function PushPermissionBanner({
  compact = false,
}: PushPermissionBannerProps) {
  const { business } = useCustomerAuth()
  const {
    shouldShowPrompt,
    needsIosInstall,
    isBusy,
    dismissPrompt,
    enablePushNotifications,
  } = usePushNotifications()

  if (!shouldShowPrompt) return null

  const handleEnable = async () => {
    const res = await enablePushNotifications()
    if (res.ok) {
      vastraToast.success("Notifications enabled", res.message)
    } else {
      vastraToast.info("Notifications not enabled", res.message)
    }
  }

  return (
    <SurfaceCard
      tone="white"
      padding={compact ? "sm" : "md"}
      className="relative border-[#D9AD52]/60 bg-[#FDFBF7]"
    >
      <button
        type="button"
        onClick={dismissPrompt}
        aria-label="Dismiss notification prompt"
        className="absolute top-3 right-3 rounded-lg p-1 text-[#7A847F] transition-colors hover:bg-[#EFEADE] hover:text-[#1C2321]"
      >
        <X className="size-3.5" />
      </button>

      <div className="flex items-start gap-3 pr-5">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
          {needsIosInstall ? (
            <Smartphone className="size-4" />
          ) : (
            <BellRing className="size-4" />
          )}
        </span>

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-xs font-semibold text-[#1C2321]">
              {needsIosInstall
                ? `Add ${business.name} to Home Screen for iPhone Alerts`
                : `Get ${business.name} Alerts on Your Device`}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#5B6662]">
              {needsIosInstall
                ? `iPhone & iPad (iOS 16.4+) require installing ${business.name} to your Home Screen before browser push notifications can be enabled.`
                : `Receive instant lock-screen updates for new collections, Instagram Reels, badge progress, unlocked rewards, and birthday gifts — even when ${business.name} is closed.`}
            </p>
          </div>

          {needsIosInstall ? (
            <ol className="space-y-1 rounded-xl border border-[#EFEADE] bg-white px-3 py-2 text-[11px] text-[#1C2321]">
              <li className="flex items-center gap-1.5">
                <Share className="size-3 shrink-0 text-[#063D2E]" />
                <span>
                  1. Tap the <strong>Share</strong> button in Safari.
                </span>
              </li>
              <li>
                2. Select <strong>Add to Home Screen</strong> and tap{" "}
                <strong>Add</strong>.
              </li>
              <li>
                3. Open <strong>{business.name}</strong> from your Home Screen and enable
                notifications in Profile.
              </li>
            </ol>
          ) : (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                type="button"
                size="sm"
                disabled={isBusy}
                onClick={() => void handleEnable()}
                className="h-8 rounded-xl px-3.5 text-xs"
              >
                <BellRing className="size-3.5 text-[#D9AD52]" />
                <span>
                  {isBusy ? "Enabling..." : "Enable Notifications"}
                </span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={dismissPrompt}
                className="h-8 rounded-xl px-3 text-xs text-[#5B6662]"
              >
                Not Now
              </Button>
            </div>
          )}
        </div>
      </div>
    </SurfaceCard>
  )
}
