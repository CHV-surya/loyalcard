"use client"

import * as React from "react"
import {
  AlertTriangle,
  BellOff,
  BellRing,
  CheckCircle2,
  Send,
  Share,
  Smartphone,
  Trash2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { usePushNotifications } from "@/hooks/use-push-notifications"
import { vastraToast } from "@/lib/toast"

export function PushSettingsCard() {
  const {
    status,
    permission,
    supported,
    needsIosInstall,
    isCurrentDeviceSubscribed,
    isLoading,
    isBusy,
    enablePushNotifications,
    disableCurrentDevicePush,
    toggleGlobalPush,
    removeDevice,
    sendTestPush,
  } = usePushNotifications()

  const handleEnable = async () => {
    const res = await enablePushNotifications()
    if (res.ok) {
      vastraToast.success("Device notifications enabled", res.message)
    } else {
      vastraToast.error("Unable to enable notifications", res.message)
    }
  }

  const handleDisableThisDevice = async () => {
    const res = await disableCurrentDevicePush()
    if (res.ok) {
      vastraToast.info("Device unsubscribed", res.message)
    }
  }

  const handleSendTest = async () => {
    const res = await sendTestPush()
    if (res.ok) {
      vastraToast.success("Test push requested", res.message)
    } else {
      vastraToast.error("Test push failed", res.message)
    }
  }

  const isConfigured = status?.configured ?? false
  const pushEnabled = status?.pushEnabled ?? true
  const devices = status?.devices ?? []

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-base font-semibold text-[#1C2321]">
          Device Push Notifications
        </h2>
        <StatusBadge
          tone={
            isCurrentDeviceSubscribed && pushEnabled
              ? "success"
              : permission === "denied"
                ? "warning"
                : "neutral"
          }
        >
          {isLoading
            ? "Checking..."
            : isCurrentDeviceSubscribed && pushEnabled
              ? "Active on this device"
              : permission === "denied"
                ? "Blocked in Browser"
                : `${devices.length} Device${devices.length === 1 ? "" : "s"}`}
        </StatusBadge>
      </div>

      <SurfaceCard padding="none" className="divide-y divide-[#EFEADE]">
        {/* Global Push Delivery Master Switch */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1C2321]">
              External Device Alerts
            </p>
            <p className="text-[11px] text-[#5B6662]">
              Receive lock-screen &amp; browser alerts even when MANHAR is closed
            </p>
          </div>
          <Switch
            disabled={isBusy || isLoading}
            checked={pushEnabled}
            onCheckedChange={(checked) => {
              void toggleGlobalPush(checked).then((res) => {
                if (res.ok) {
                  vastraToast.info(
                    checked
                      ? "External push alerts resumed"
                      : "External push alerts paused (in-app notifications still active)"
                  )
                } else {
                  vastraToast.error(
                    "Unable to update push setting",
                    res.error || "Please try again."
                  )
                }
              })
            }}
            aria-label="Toggle external device push notifications"
          />
        </div>

        {/* This Device Controls */}
        <div className="space-y-3 px-4 py-3.5">
          {!isLoading && !isConfigured ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] p-3 text-[11px] text-[#5B6662]">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[#B58A33]" />
              <span>
                {status?.configError ||
                  "Web Push VAPID keys are not configured on this server yet."}{" "}
                In-app notifications continue working normally.
              </span>
            </div>
          ) : needsIosInstall ? (
            <div className="space-y-2 rounded-xl border border-[#D9AD52]/50 bg-[#FDFBF7] p-3 text-[11px] text-[#1C2321]">
              <p className="flex items-center gap-1.5 font-semibold text-[#063D2E]">
                <Smartphone className="size-3.5" />
                <span>iPhone &amp; iPad Setup Guide (iOS 16.4+)</span>
              </p>
              <p className="text-[#5B6662]">
                Apple Safari only delivers Web Push to apps added to your Home
                Screen:
              </p>
              <ol className="space-y-1 pl-1 text-[#1C2321]">
                <li className="flex items-center gap-1.5">
                  <Share className="size-3 shrink-0 text-[#063D2E]" />
                  <span>
                    1. Tap Safari&apos;s <strong>Share</strong> icon.
                  </span>
                </li>
                <li>
                  2. Choose <strong>Add to Home Screen</strong> and tap{" "}
                  <strong>Add</strong>.
                </li>
                <li>
                  3. Open <strong>MANHAR</strong> from your Home Screen icon,
                  then tap <strong>Enable on This Device</strong> below.
                </li>
              </ol>
            </div>
          ) : !supported ? (
            <p className="text-[11px] text-[#5B6662]">
              This browser does not support Web Push notifications. Try Chrome,
              Edge, or Safari on iOS 16.4+ (added to Home Screen).
            </p>
          ) : permission === "denied" ? (
            <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-[11px] text-destructive">
              <BellOff className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Browser notifications are currently blocked for this site. Open
                your browser&apos;s site permissions for MANHAR, allow
                Notifications, and reload this page.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {isCurrentDeviceSubscribed ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleSendTest()}
                    className="h-8 rounded-xl text-xs"
                  >
                    <Send className="size-3 text-[#063D2E]" />
                    <span>Send Test Alert</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleDisableThisDevice()}
                    className="h-8 rounded-xl text-xs text-destructive hover:bg-destructive/5 hover:text-destructive"
                  >
                    <BellOff className="size-3" />
                    <span>Disable on This Device</span>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy || isLoading}
                  onClick={() => void handleEnable()}
                  className="h-9 rounded-xl text-xs"
                >
                  <BellRing className="size-3.5 text-[#D9AD52]" />
                  <span>
                    {isBusy
                      ? "Enabling..."
                      : "Enable Notifications on This Device"}
                  </span>
                </Button>
              )}
            </div>
          )}

          {/* Connected Devices List (Multi-Device Support) */}
          {devices.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] font-semibold tracking-wider text-[#7A847F] uppercase">
                Subscribed Devices ({devices.length})
              </p>
              <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#EFEADE] bg-[#FDFBF7]">
                {devices.map((dev) => (
                  <div
                    key={dev.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 className="size-3.5 shrink-0 text-[#063D2E]" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#1C2321]">
                          {dev.deviceLabel}
                        </p>
                        <p className="text-[10px] text-[#7A847F]">
                          Added{" "}
                          {new Date(dev.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        void removeDevice(dev.id).then((removed) => {
                          if (removed) {
                            vastraToast.info("Device removed", dev.deviceLabel)
                          }
                        })
                      }}
                      aria-label={`Remove ${dev.deviceLabel}`}
                      className="rounded-lg p-1.5 text-[#7A847F] transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SurfaceCard>
    </section>
  )
}
