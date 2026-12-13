"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="top-right"
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-[#063D2E]" />,
        info: <InfoIcon className="size-4 text-[#063D2E]" />,
        warning: <TriangleAlertIcon className="size-4 text-[#B58A33]" />,
        error: <OctagonXIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin text-[#063D2E]" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "bg-white text-[#1C2321] border border-[#E5DFCF] shadow-vastra rounded-xl font-sans",
          title: "font-medium text-sm text-[#1C2321]",
          description: "text-xs text-[#5B6662]",
          actionButton: "bg-[#063D2E] text-[#F8F5EC] hover:bg-[#022B20]",
          cancelButton: "bg-[#EDE8DC] text-[#063D2E]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
