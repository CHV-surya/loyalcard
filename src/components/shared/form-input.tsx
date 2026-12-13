"use client"

import * as React from "react"
import { Eye, EyeOff } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

export interface FormInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: string
  leftIcon?: React.ReactNode
  containerClassName?: string
}

export const FormInput = React.forwardRef<HTMLInputElement, FormInputProps>(
  (
    {
      label,
      error,
      hint,
      leftIcon,
      type = "text",
      id,
      className,
      containerClassName,
      required,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId()
    const inputId = id ?? generatedId
    const [showPassword, setShowPassword] = React.useState(false)
    const isPassword = type === "password"
    const resolvedType = isPassword ? (showPassword ? "text" : "password") : type

    return (
      <div className={cn("space-y-1.5", containerClassName)}>
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor={inputId}
            className="text-[13px] font-medium text-[#1C2321]"
          >
            {label}
            {required && <span className="ml-0.5 text-destructive">*</span>}
          </Label>
        </div>

        <div className="relative">
          {leftIcon && (
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#5B6662]">
              {leftIcon}
            </span>
          )}
          <Input
            ref={ref}
            id={inputId}
            type={resolvedType}
            aria-invalid={Boolean(error)}
            className={cn(
              leftIcon && "pl-10",
              isPassword && "pr-10",
              className
            )}
            {...props}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-[#5B6662] transition-colors hover:text-[#063D2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#063D2E]/30"
              aria-label={showPassword ? "Hide password" : "Show password"}
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
            </button>
          )}
        </div>

        {error ? (
          <p className="text-xs font-medium text-destructive" role="alert">
            {error}
          </p>
        ) : hint ? (
          <p className="text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </div>
    )
  }
)

FormInput.displayName = "FormInput"
