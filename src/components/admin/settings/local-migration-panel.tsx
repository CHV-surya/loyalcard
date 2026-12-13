"use client"

import * as React from "react"
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  Loader2,
  Trash2,
  UploadCloud,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import { vastraToast } from "@/lib/toast"
import type { MigrationReport } from "@/server/services/migration.service"

const LEGACY_KEYS = [
  "vastra_store_auth_user",
  "vastra_customer_auth_session_v2",
  "vastra_admin_customers_v1",
  "vastra_stamp_transactions_v1",
  "vastra_reward_definitions_v1",
  "vastra_reward_vouchers_v1",
  "vastra_reward_redemptions_v1",
  "vastra_campaigns_v1",
  "vastra_birthday_config_v1",
  "vastra_birthday_grants_v1",
  "vastra_customer_notifications_v1",
  "vastra_customer_notif_prefs_v1",
] as const

function safeParseKey(key: string): unknown {
  if (typeof window === "undefined") return undefined
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

function collectLocalStoragePayload() {
  return {
    customers: safeParseKey("vastra_admin_customers_v1"),
    stampTransactions: safeParseKey("vastra_stamp_transactions_v1"),
    rewardDefinitions: safeParseKey("vastra_reward_definitions_v1"),
    rewardVouchers: safeParseKey("vastra_reward_vouchers_v1"),
    rewardRedemptions: safeParseKey("vastra_reward_redemptions_v1"),
    campaigns: safeParseKey("vastra_campaigns_v1"),
    birthdayConfig: safeParseKey("vastra_birthday_config_v1"),
    birthdayGrants: safeParseKey("vastra_birthday_grants_v1"),
    customerNotifications: safeParseKey("vastra_customer_notifications_v1"),
    notificationPreferences: safeParseKey("vastra_customer_notif_prefs_v1"),
  }
}

const MIGRATION_KEYS_EVENT = "vastra:legacy-keys-scan"
let cachedDetectedJson = "[]"
let cachedDetectedList: string[] = []
const EMPTY_KEY_LIST: string[] = []

function getDetectedKeysSnapshot(): string[] {
  if (typeof window === "undefined") return EMPTY_KEY_LIST
  const present = LEGACY_KEYS.filter(
    (k) => window.localStorage.getItem(k) !== null
  )
  const serialized = JSON.stringify(present)
  if (serialized === cachedDetectedJson) return cachedDetectedList
  cachedDetectedJson = serialized
  cachedDetectedList = present
  return cachedDetectedList
}

function getServerKeysSnapshot(): string[] {
  return EMPTY_KEY_LIST
}

function subscribeLegacyKeys(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  window.addEventListener("storage", cb)
  window.addEventListener(MIGRATION_KEYS_EVENT, cb)
  return () => {
    window.removeEventListener("storage", cb)
    window.removeEventListener(MIGRATION_KEYS_EVENT, cb)
  }
}

export function LocalMigrationPanel() {
  const detectedKeys = React.useSyncExternalStore(
    subscribeLegacyKeys,
    getDetectedKeysSnapshot,
    getServerKeysSnapshot
  )
  const [running, setRunning] = React.useState(false)
  const [report, setReport] = React.useState<MigrationReport | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const runMigration = async (mode: "preview" | "execute") => {
    setRunning(true)
    setError(null)
    try {
      const payload = collectLocalStoragePayload()
      const res = await fetch("/api/admin/migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ mode, payload }),
      })
      const data = (await res.json().catch(() => null)) as {
        report?: MigrationReport
        error?: string
      } | null

      if (!res.ok || !data?.report) {
        const msg = data?.error || "Migration request failed."
        setError(msg)
        vastraToast.error("Migration error", msg)
        return
      }

      setReport(data.report)
      vastraToast.success(
        mode === "preview" ? "Migration preview ready" : "Migration completed",
        mode === "preview"
          ? "Review counts and warnings before importing into Neon PostgreSQL."
          : "Records imported idempotently. Local browser data remains preserved until you choose to clear it."
      )
    } catch {
      setError("Network error while contacting migration endpoint.")
    } finally {
      setRunning(false)
    }
  }

  const handleRetireLegacyKeys = () => {
    if (typeof window === "undefined") return
    for (const key of LEGACY_KEYS) {
      window.localStorage.removeItem(key)
    }
    window.dispatchEvent(new Event(MIGRATION_KEYS_EVENT))
    vastraToast.info(
      "Legacy localStorage keys retired",
      "All 12 prototype keys removed from this browser."
    )
  }

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-[#063D2E]" />
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Prototype Data Migration (localStorage → Neon)
            </h2>
          </div>
          <p className="text-xs text-[#5B6662]">
            Safely preview and idempotently import legacy browser prototype
            records into Neon PostgreSQL. Existing browser keys are never
            deleted automatically.
          </p>
        </div>

        <StatusBadge tone={detectedKeys.length > 0 ? "gold" : "success"}>
          {detectedKeys.length > 0
            ? `${detectedKeys.length} legacy keys detected`
            : "Browser storage clean"}
        </StatusBadge>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={running || detectedKeys.length === 0}
          onClick={() => void runMigration("preview")}
        >
          {running ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Eye className="size-3.5 text-[#063D2E]" />
          )}
          <span>Preview Migration</span>
        </Button>

        <Button
          type="button"
          size="sm"
          disabled={running || detectedKeys.length === 0}
          onClick={() => void runMigration("execute")}
        >
          {running ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <UploadCloud className="size-3.5 text-[#D9AD52]" />
          )}
          <span>Import into Neon (Idempotent)</span>
        </Button>

        {report?.mode === "execute" &&
          report.failures.length === 0 &&
          detectedKeys.length > 0 && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleRetireLegacyKeys}
            >
              <Trash2 className="size-3.5" />
              <span>Retire Verified localStorage Keys</span>
            </Button>
          )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="space-y-3 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#063D2E]">
              <CheckCircle2 className="size-4" />
              {report.mode === "preview"
                ? "Dry-Run Preview Report"
                : "Executed Migration Report"}
            </span>
            <span className="text-[11px] text-[#5B6662]">
              {new Date(report.executedAt).toLocaleString("en-IN")}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5DFCF] text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                <tr>
                  <th className="py-2 pr-3">Collection</th>
                  <th className="px-2 py-2 text-right">Total</th>
                  <th className="px-2 py-2 text-right">
                    {report.mode === "preview" ? "Will Import" : "Imported"}
                  </th>
                  <th className="px-2 py-2 text-right">Skipped</th>
                  <th className="py-2 pl-2 text-right">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEADE]">
                {Object.entries(report.counts).map(([entity, stats]) => (
                  <tr key={entity}>
                    <td className="py-1.5 pr-3 font-medium text-[#1C2321]">
                      {entity}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {stats.total}
                    </td>
                    <td className="px-2 py-1.5 text-right font-semibold text-[#063D2E] tabular-nums">
                      {stats.imported}
                    </td>
                    <td className="px-2 py-1.5 text-right text-[#5B6662] tabular-nums">
                      {stats.skipped}
                    </td>
                    <td className="py-1.5 pl-2 text-right font-semibold text-destructive tabular-nums">
                      {stats.failed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.warnings.length > 0 && (
            <div className="space-y-1 rounded-lg border border-[#D9AD52]/40 bg-[#F3E8CE]/40 p-2.5">
              <p className="font-semibold text-[#022B20]">
                Warnings ({report.warnings.length})
              </p>
              {report.warnings.slice(0, 5).map((w, i) => (
                <p key={i} className="text-[11px] text-[#5B6662]">
                  [{w.entity}] {w.recordRef}: {w.reason}
                </p>
              ))}
            </div>
          )}

          {report.failures.length > 0 && (
            <div className="space-y-1 rounded-lg border border-destructive/25 bg-destructive/5 p-2.5 text-destructive">
              <p className="font-semibold">
                Failed Records ({report.failures.length})
              </p>
              {report.failures.slice(0, 5).map((f, i) => (
                <p key={i} className="text-[11px]">
                  [{f.entity}] {f.recordRef}: {f.reason}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </SurfaceCard>
  )
}
