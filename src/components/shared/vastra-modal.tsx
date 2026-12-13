"use client"

import * as React from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface VastraModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children?: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

export function VastraModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: VastraModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          className ??
          "max-w-md rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg"
        }
      >
        <DialogHeader className="space-y-1.5 text-left">
          <DialogTitle className="font-serif text-xl font-semibold text-[#1C2321]">
            {title}
          </DialogTitle>
          {description && (
            <DialogDescription className="text-sm leading-relaxed text-[#5B6662]">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        {children && <div className="py-1">{children}</div>}
        {footer && (
          <DialogFooter className="-mx-6 -mb-6 mt-2 rounded-b-2xl border-t border-[#E5DFCF] bg-[#FDFBF7] px-6 py-4">
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface ConfirmModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: "default" | "destructive"
  onConfirm: () => void
}

export function ConfirmModal({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  onConfirm,
}: ConfirmModalProps) {
  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}
