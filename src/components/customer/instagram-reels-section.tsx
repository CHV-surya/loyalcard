"use client"

import * as React from "react"
import { Camera, ExternalLink, Film, Pause, Play } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface CustomerReelItem {
  id: string
  title: string
  caption: string
  instagramUrl: string
  thumbnailUrl?: string
  videoPreviewUrl?: string
  videoPreviewDurationMs?: number
  publishedAt: string
}

function ReelPreviewCard({ reel }: { reel: CustomerReelItem }) {
  const videoRef = React.useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = React.useState(false)

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.muted = true
      void video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false))
    } else {
      video.pause()
      setIsPlaying(false)
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5DFCF] bg-white shadow-vastra-sm">
      {reel.videoPreviewUrl ? (
        <div className="relative aspect-[4/5] max-h-72 w-full bg-[#022B20]">
          <video
            ref={videoRef}
            src={reel.videoPreviewUrl}
            poster={reel.thumbnailUrl}
            muted
            loop
            playsInline
            preload="metadata"
            onEnded={() => setIsPlaying(false)}
            onPause={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
            className="size-full object-cover"
          />
          <button
            type="button"
            onClick={togglePlay}
            aria-label={
              isPlaying
                ? `Pause ${reel.title} preview`
                : `Play ${reel.title} preview`
            }
            className="absolute inset-0 flex items-center justify-center bg-black/15 transition-colors hover:bg-black/25"
          >
            <span className="flex size-12 items-center justify-center rounded-full border border-[#D9AD52]/80 bg-[#063D2E]/90 text-[#F8F5EC] shadow-md backdrop-blur-xs">
              {isPlaying ? (
                <Pause className="size-5 text-[#D9AD52]" />
              ) : (
                <Play className="ml-0.5 size-5 text-[#D9AD52]" />
              )}
            </span>
          </button>
          <span className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-[#022B20]/85 px-2.5 py-1 text-[10px] font-semibold text-[#D9AD52] backdrop-blur-xs">
            <Film className="size-3" />
            <span>
              {reel.videoPreviewDurationMs
                ? `${(reel.videoPreviewDurationMs / 1000).toFixed(1)}s Preview`
                : "Reel Preview"}
            </span>
          </span>
        </div>
      ) : reel.thumbnailUrl ? (
        <div className="relative max-h-56 w-full overflow-hidden bg-[#022B20]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={reel.thumbnailUrl}
            alt={reel.title}
            className="h-52 w-full object-cover"
          />
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-[#022B20]/85 px-2.5 py-1 text-[10px] font-semibold text-[#D9AD52]">
            <Film className="size-3" />
            <span>Instagram Reel</span>
          </span>
        </div>
      ) : null}

      <div className="space-y-3 p-4">
        <div>
          <p className="font-serif text-sm font-semibold text-[#1C2321]">
            {reel.title}
          </p>
          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-[#5B6662]">
            {reel.caption}
          </p>
        </div>

        <a
          href={reel.instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ variant: "default", size: "sm" }),
            "h-9.5 w-full rounded-xl text-xs"
          )}
        >
          <Camera className="size-3.5 text-[#D9AD52]" />
          <span>View on Instagram</span>
          <ExternalLink className="size-3 text-[#D9AD52]" />
        </a>
      </div>
    </div>
  )
}

export function InstagramReelsSection() {
  const { business } = useCustomerAuth()
  const [reels, setReels] = React.useState<CustomerReelItem[]>([])
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    let cancelled = false
    fetch("/api/customer/reels", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return []
        const data = (await res.json().catch(() => null)) as {
          reels?: CustomerReelItem[]
        } | null
        return data?.reels ?? []
      })
      .then((list) => {
        if (cancelled) return
        setReels(list)
        setLoading(false)
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="space-y-3" aria-label="Instagram Reels">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            Latest Style Previews
          </p>
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Instagram Reels
          </h2>
        </div>
        <StatusBadge tone="gold">
          <Film className="size-3" />
          <span>{reels.length} Live</span>
        </StatusBadge>
      </div>

      {loading ? (
        <SurfaceCard tone="ivory" padding="sm">
          <p className="text-xs text-[#5B6662]">Loading latest Reels…</p>
        </SurfaceCard>
      ) : reels.length === 0 ? (
        <SurfaceCard tone="ivory" padding="sm">
          <p className="text-xs text-[#5B6662]">
            New {business.displayName} Instagram Reels will appear here as soon as
            our style team publishes them.
          </p>
        </SurfaceCard>
      ) : (
        <div className="space-y-3">
          {reels.map((reel) => (
            <ReelPreviewCard key={reel.id} reel={reel} />
          ))}
        </div>
      )}
    </section>
  )
}
