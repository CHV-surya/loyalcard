"use client"

import * as React from "react"
import {
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { FormInput } from "@/components/shared/form-input"
import { VastraModal } from "@/components/shared/vastra-modal"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { vastraToast } from "@/lib/toast"

interface HomeContentItem {
  id: string
  contentType: "collection" | "announcement" | "banner"
  badge: string
  title: string
  subtitle: string | null
  summary: string
  accentTone: "forest" | "gold" | "ivory"
  imageUrl: string | null
  startsAt: string | null
  endsAt: string | null
  isActive: boolean
}

export function HomeContentPanel() {
  const [items, setItems] = React.useState<HomeContentItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [open, setOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement | null>(null)

  const [form, setForm] = React.useState({
    contentType: "collection" as "collection" | "announcement" | "banner",
    badge: "",
    title: "",
    subtitle: "",
    summary: "",
    accentTone: "forest" as "forest" | "gold" | "ivory",
    imageUrl: "",
    startsAt: "",
    endsAt: "",
  })

  React.useEffect(() => {
    let cancelled = false
    fetch("/api/admin/home-content", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return []
        const data = (await res.json().catch(() => null)) as {
          items?: HomeContentItem[]
        } | null
        return data?.items ?? []
      })
      .then((list) => {
        if (!cancelled) {
          setItems(list)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      fd.append("entityType", "general")
      const res = await fetch("/api/media/upload", {
        method: "POST",
        credentials: "include",
        body: fd,
      })
      const data = (await res.json().catch(() => null)) as {
        asset?: { url: string }
        error?: string
      } | null
      if (!res.ok || !data?.asset?.url) {
        vastraToast.error("Upload failed", data?.error || "Could not upload image.")
        return
      }
      setForm((prev) => ({ ...prev, imageUrl: data.asset!.url }))
      vastraToast.success("Image uploaded", "Stored in Neon Object Storage.")
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch("/api/admin/home-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...form, isActive: true }),
      })
      const data = (await res.json().catch(() => null)) as {
        item?: HomeContentItem
        error?: string
      } | null
      if (!res.ok || !data?.item) {
        vastraToast.error("Save failed", data?.error || "Could not create item.")
        return
      }
      setItems((prev) => [data.item!, ...prev])
      setOpen(false)
      setForm({
        contentType: "collection",
        badge: "",
        title: "",
        subtitle: "",
        summary: "",
        accentTone: "forest",
        imageUrl: "",
        startsAt: "",
        endsAt: "",
      })
      vastraToast.success("Homepage content published")
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (item: HomeContentItem) => {
    const res = await fetch(
      `/api/admin/home-content/${encodeURIComponent(item.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isActive: !item.isActive }),
      }
    )
    if (res.ok) {
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, isActive: !x.isActive } : x))
      )
    }
  }

  const handleDelete = async (id: string) => {
    const res = await fetch(
      `/api/admin/home-content/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        credentials: "include",
      }
    )
    if (res.ok) {
      setItems((prev) => prev.filter((x) => x.id !== id))
      vastraToast.info("Content item removed")
    }
  }

  return (
    <SurfaceCard padding="lg" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-[#063D2E]" />
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Customer Home Highlights &amp; Announcements
            </h2>
          </div>
          <p className="text-xs text-[#5B6662]">
            Manage seasonal collection highlights, festival notices, and promo
            banners displayed on the Customer App home screen.
          </p>
        </div>

        <Button type="button" size="sm" onClick={() => setOpen(true)}>
          <Plus className="size-4" />
          <span>Add Highlight</span>
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-[#5B6662]">
          <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
          <span>Loading storefront content…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DFD7C4] bg-[#F8F5EC]/60 p-5 text-center text-xs text-[#5B6662]">
          No active homepage highlights configured yet. Add a collection
          highlight, festival announcement, or promotional banner above.
        </div>
      ) : (
        <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#EFEADE] bg-white">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="gold">{item.contentType}</StatusBadge>
                  <span className="text-[11px] font-medium text-[#063D2E]">
                    {item.badge}
                  </span>
                  <StatusBadge tone={item.isActive ? "success" : "neutral"}>
                    {item.isActive ? "Active" : "Inactive"}
                  </StatusBadge>
                </div>
                <p className="text-sm font-semibold text-[#1C2321]">
                  {item.title}
                </p>
                <p className="line-clamp-1 text-xs text-[#5B6662]">
                  {item.summary}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void handleToggle(item)}
                >
                  {item.isActive ? "Deactivate" : "Activate"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => void handleDelete(item.id)}
                  aria-label="Delete highlight"
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <VastraModal
        open={open}
        onOpenChange={setOpen}
        title="Add Customer Home Highlight"
        description="Published items appear live in the VASTRA Customer Mobile App."
        className="max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-lg"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="hc-type" className="text-xs font-medium">
                Content Type
              </Label>
              <select
                id="hc-type"
                value={form.contentType}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    contentType: e.target.value as
                      | "collection"
                      | "announcement"
                      | "banner",
                  }))
                }
                className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
              >
                <option value="collection">New Collection</option>
                <option value="announcement">Festival / Store Announcement</option>
                <option value="banner">Promotional Banner</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="hc-tone" className="text-xs font-medium">
                Card Accent
              </Label>
              <select
                id="hc-tone"
                value={form.accentTone}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    accentTone: e.target.value as "forest" | "gold" | "ivory",
                  }))
                }
                className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
              >
                <option value="forest">Forest Green</option>
                <option value="gold">Warm Gold</option>
                <option value="ivory">Ivory Cream</option>
              </select>
            </div>
          </div>

          <FormInput
            label="Season / Badge Label"
            placeholder="e.g. Winter Handloom 2026"
            value={form.badge}
            onChange={(e) => setForm((p) => ({ ...p, badge: e.target.value }))}
            required
          />

          <FormInput
            label="Headline"
            placeholder="e.g. Banarasi & Chanderi Festive Edit"
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            required
          />

          <FormInput
            label="Fabric / Sub-note (Optional)"
            placeholder="e.g. Handwoven Pure Silk"
            value={form.subtitle}
            onChange={(e) =>
              setForm((p) => ({ ...p, subtitle: e.target.value }))
            }
          />

          <div className="space-y-1.5">
            <Label htmlFor="hc-summary" className="text-xs font-medium">
              Summary *
            </Label>
            <textarea
              id="hc-summary"
              rows={2}
              required
              value={form.summary}
              onChange={(e) =>
                setForm((p) => ({ ...p, summary: e.target.value }))
              }
              className="w-full rounded-lg border border-input bg-white px-3 py-2 text-sm"
              placeholder="Short description shown to customers..."
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormInput
              label="Display From (Optional)"
              type="datetime-local"
              value={form.startsAt}
              onChange={(e) =>
                setForm((p) => ({ ...p, startsAt: e.target.value }))
              }
            />
            <FormInput
              label="Display Until (Optional)"
              type="datetime-local"
              value={form.endsAt}
              onChange={(e) =>
                setForm((p) => ({ ...p, endsAt: e.target.value }))
              }
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#EFEADE] bg-[#FDFBF7] px-3.5 py-2.5 text-xs">
            <span className="truncate text-[#5B6662]">
              {form.imageUrl ? "Cloud image attached" : "Optional banner image"}
            </span>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleUploadImage(e)}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                <ImagePlus className="size-3.5 text-[#063D2E]" />
                <span>{uploading ? "Uploading..." : "Upload Image"}</span>
              </Button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Publishing..." : "Publish Highlight"}
            </Button>
          </div>
        </form>
      </VastraModal>
    </SurfaceCard>
  )
}
