"use client"

import * as React from "react"
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  Send,
  Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { VastraModal } from "@/components/shared/vastra-modal"
import { StatusBadge } from "@/components/shared/status-badge"
import {
  buildCustomerWhatsAppUrl,
  DEFAULT_CUSTOMER_WHATSAPP_TEMPLATE,
  normalizeWhatsappPhone,
  renderWhatsappTemplate,
} from "@/lib/whatsapp-utils"
import type { Customer } from "@/types/customer"
import { cn } from "@/lib/utils"

type QueueItemStatus = "pending" | "opened" | "popup_blocked" | "invalid_phone"

interface WhatsAppMessagingModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  customers: Customer[]
}

export function WhatsAppMessagingModal({
  open,
  onOpenChange,
  customers,
}: WhatsAppMessagingModalProps) {
  const [template, setTemplate] = React.useState(
    DEFAULT_CUSTOMER_WHATSAPP_TEMPLATE
  )
  const sessionKey = `${open ? "open" : "closed"}:${customers.map((c) => c.id).join(",")}`
  const [queueState, setQueueState] = React.useState<{
    sessionKey: string
    overrides: Record<string, QueueItemStatus>
    popupWarning: boolean
  }>({
    sessionKey,
    overrides: {},
    popupWarning: false,
  })

  const statuses = React.useMemo(() => {
    const activeOverrides =
      queueState.sessionKey === sessionKey ? queueState.overrides : {}
    const next: Record<string, QueueItemStatus> = {}
    for (const c of customers) {
      const norm = normalizeWhatsappPhone(c.phone)
      next[c.id] = activeOverrides[c.id] ?? (norm.valid ? "pending" : "invalid_phone")
    }
    return next
  }, [customers, queueState, sessionKey])

  const popupWarning =
    queueState.sessionKey === sessionKey ? queueState.popupWarning : false

  const updateCustomerStatus = (
    customerId: string,
    status: QueueItemStatus,
    flagPopupWarning = false
  ) => {
    setQueueState((prev) => {
      const baseOverrides = prev.sessionKey === sessionKey ? prev.overrides : {}
      const basePopup = prev.sessionKey === sessionKey ? prev.popupWarning : false
      return {
        sessionKey,
        overrides: { ...baseOverrides, [customerId]: status },
        popupWarning: flagPopupWarning ? true : basePopup,
      }
    })
  }

  const isBulk = customers.length > 1
  const singleCustomer = customers.length === 1 ? customers[0] : null

  const openChatForCustomer = (customer: Customer) => {
    const personalized = renderWhatsappTemplate(template, customer.fullName)
    const built = buildCustomerWhatsAppUrl({
      phone: customer.phone,
      message: personalized,
    })

    if (!built.ok) {
      updateCustomerStatus(customer.id, "invalid_phone")
      return false
    }

    const win = window.open(built.url, "_blank", "noopener,noreferrer")
    if (!win || win.closed || typeof win.closed === "undefined") {
      updateCustomerStatus(customer.id, "popup_blocked", true)
      return false
    }

    updateCustomerStatus(customer.id, "opened")
    return true
  }

  const nextPendingCustomer = React.useMemo(() => {
    return (
      customers.find(
        (c) =>
          statuses[c.id] === "pending" || statuses[c.id] === "popup_blocked"
      ) ?? null
    )
  }, [customers, statuses])

  const openedCount = customers.filter(
    (c) => statuses[c.id] === "opened"
  ).length
  const blockedCount = customers.filter(
    (c) => statuses[c.id] === "popup_blocked"
  ).length
  const invalidCount = customers.filter(
    (c) => statuses[c.id] === "invalid_phone"
  ).length

  const previewCustomer = nextPendingCustomer ?? customers[0] ?? null
  const previewMessage = previewCustomer
    ? renderWhatsappTemplate(template, previewCustomer.fullName)
    : template

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        isBulk
          ? `Message Selected on WhatsApp (${customers.length})`
          : `WhatsApp · ${singleCustomer?.fullName ?? "Customer"}`
      }
      description={
        isBulk
          ? "Review and edit your greeting template, then open each individual WhatsApp chat sequentially from the queue below."
          : "Review or edit the greeting message below, then open this customer's individual WhatsApp chat."
      }
      className="sm:max-w-xl"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>

          {singleCustomer ? (
            <Button
              type="button"
              disabled={statuses[singleCustomer.id] === "invalid_phone"}
              onClick={() => openChatForCustomer(singleCustomer)}
              className="bg-[#128C7E] text-white hover:bg-[#0E7468]"
            >
              <MessageCircle className="size-4" />
              <span>Open WhatsApp Chat</span>
              <ExternalLink className="size-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!nextPendingCustomer}
              onClick={() => {
                if (nextPendingCustomer) {
                  openChatForCustomer(nextPendingCustomer)
                }
              }}
              className="bg-[#128C7E] text-white hover:bg-[#0E7468]"
            >
              <Send className="size-4" />
              <span>
                {nextPendingCustomer
                  ? `Open Next Chat (${nextPendingCustomer.fullName})`
                  : `All Valid Chats Opened (${openedCount}/${customers.length - invalidCount})`}
              </span>
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Manual Send Disclosure */}
        <div className="rounded-xl border border-[#D9AD52]/45 bg-[#FDFBF7] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#5B6662]">
          <strong className="text-[#063D2E]">Manual review required:</strong>{" "}
          Chats open individually in WhatsApp with prefilled text so you can
          verify and tap Send yourself. No WhatsApp group is created and
          messages are never sent automatically.
        </div>

        {/* Popup Blocker Warning Banner */}
        {popupWarning && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-50 p-3 text-[11px] text-amber-950"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">
                Browser popup blocker prevented opening a chat tab.
              </p>
              <p className="mt-0.5">
                No recipient was skipped. Allow popups for this site or click
                the direct <strong>Open Link</strong> button beside any blocked
                customer below.
              </p>
            </div>
          </div>
        )}

        {/* Editable Message Template */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="whatsapp-message-template"
              className="text-xs font-semibold text-[#1C2321]"
            >
              Greeting Message Template{" "}
              {isBulk && (
                <span className="font-normal text-[#7A847F]">
                  (use <code className="font-mono text-[#063D2E]">{"{name}"}</code>{" "}
                  for customer name)
                </span>
              )}
            </label>
            <button
              type="button"
              onClick={() => setTemplate(DEFAULT_CUSTOMER_WHATSAPP_TEMPLATE)}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#063D2E] hover:underline"
            >
              <RotateCcw className="size-3" />
              Reset Default
            </button>
          </div>
          <textarea
            id="whatsapp-message-template"
            rows={3}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="w-full rounded-xl border border-[#DDD6C5] bg-white p-3 text-xs leading-relaxed text-[#1C2321] focus:border-[#063D2E] focus:outline-none"
          />
        </div>

        {/* Live Personalized Preview */}
        {previewCustomer && (
          <div className="rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] p-3">
            <p className="text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
              Message Preview · {previewCustomer.fullName}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#1C2321]">
              {previewMessage}
            </p>
          </div>
        )}

        {/* Recipient Queue / Single Customer Phone Card */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C2321]">
              <Users className="size-3.5 text-[#063D2E]" />
              {isBulk
                ? `Recipient Queue (${openedCount} opened · ${customers.length - openedCount - invalidCount} pending${blockedCount > 0 ? ` · ${blockedCount} blocked` : ""}${invalidCount > 0 ? ` · ${invalidCount} invalid phone` : ""})`
                : "Recipient Details"}
            </span>
          </div>

          <div className="max-h-56 divide-y divide-[#EFEADE] overflow-y-auto rounded-xl border border-[#E5DFCF] bg-white">
            {customers.map((customer) => {
              const norm = normalizeWhatsappPhone(customer.phone)
              const personalized = renderWhatsappTemplate(
                template,
                customer.fullName
              )
              const built = buildCustomerWhatsAppUrl({
                phone: customer.phone,
                message: personalized,
              })
              const st = statuses[customer.id] ?? (norm.valid ? "pending" : "invalid_phone")

              return (
                <div
                  key={customer.id}
                  className={cn(
                    "flex items-center justify-between gap-3 px-3.5 py-2.5",
                    st === "popup_blocked" && "bg-amber-50/60"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold text-[#1C2321]">
                        {customer.fullName}
                      </p>
                      <span className="font-mono text-[10px] text-[#7A847F]">
                        {customer.customerId}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5B6662]">
                      {norm.valid ? (
                        <span>
                          Normalized:{" "}
                          <strong className="font-mono text-[#063D2E]">
                            {norm.display}
                          </strong>
                        </span>
                      ) : (
                        <span className="text-destructive">
                          {norm.error || "Invalid phone number"} ({customer.phone})
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {st === "opened" && (
                      <StatusBadge tone="success">
                        <CheckCircle2 className="size-3" />
                        Opened
                      </StatusBadge>
                    )}
                    {st === "popup_blocked" && (
                      <StatusBadge tone="gold">Blocked</StatusBadge>
                    )}
                    {st === "invalid_phone" && (
                      <StatusBadge tone="neutral">Invalid</StatusBadge>
                    )}

                    {built.ok && (
                      <a
                        href={built.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          updateCustomerStatus(customer.id, "opened")
                        }
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                          st === "popup_blocked"
                            ? "border-amber-600 bg-amber-600 text-white hover:bg-amber-700"
                            : "border-[#128C7E]/40 bg-[#128C7E]/10 text-[#0E7468] hover:bg-[#128C7E] hover:text-white"
                        )}
                      >
                        <MessageCircle className="size-3" />
                        <span>
                          {st === "popup_blocked"
                            ? "Open Link"
                            : st === "opened"
                              ? "Reopen"
                              : "Open"}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </VastraModal>
  )
}
