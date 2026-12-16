/**
 * WhatsApp phone normalization & message template helpers for Admin Customer Management.
 * Uses official `https://wa.me/<digits>?text=...` links so staff review and send messages
 * manually — never sends messages automatically and never creates WhatsApp groups.
 */

export const DEFAULT_CUSTOMER_WHATSAPP_TEMPLATE =
  "Hello {name}, warm greetings from MANHAR Shopping Mall! We'd love to welcome you back to explore our latest collection and your exclusive member privileges."

export interface NormalizedWhatsAppPhone {
  valid: boolean
  digits: string
  display: string
  error?: string
}

/**
 * Normalizes a stored customer phone number into international WhatsApp digits (no `+`).
 * Examples (defaultCountryCode = "91"):
 * - "+91 98765 43210"  -> "919876543210"
 * - "98765-43210"      -> "919876543210"
 * - "09876543210"      -> "919876543210"
 * - "0091 9876543210"  -> "919876543210"
 * - "+1 (415) 555-2671" -> "14155552671"
 */
export function normalizeWhatsappPhone(
  rawPhone: string | null | undefined,
  defaultCountryCode = "91"
): NormalizedWhatsAppPhone {
  const raw = (rawPhone ?? "").trim()
  if (!raw) {
    return {
      valid: false,
      digits: "",
      display: "",
      error: "Phone number is missing.",
    }
  }

  let digits = raw.replace(/[^0-9]/g, "")

  // Strip international exit prefix "00" if present
  if (digits.startsWith("00") && digits.length > 10) {
    digits = digits.slice(2)
  }

  // Indian trunk prefix "0" + 10-digit mobile -> prepend default country code
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = `${defaultCountryCode}${digits.slice(1)}`
  } else if (digits.length === 10) {
    digits = `${defaultCountryCode}${digits}`
  }

  // E.164 valid range: 11..15 digits with country code (minimum 10 for short country codes)
  if (digits.length < 10 || digits.length > 15) {
    return {
      valid: false,
      digits,
      display: raw,
      error: "Phone number must contain a valid country code and 10–15 digits.",
    }
  }

  const display =
    digits.startsWith("91") && digits.length === 12
      ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
      : `+${digits}`

  return {
    valid: true,
    digits,
    display,
  }
}

export function renderWhatsappTemplate(
  template: string,
  customerName: string
): string {
  const cleanName = customerName.trim() || "Valued Customer"
  return template.replace(/\{name\}/gi, cleanName)
}

export function buildCustomerWhatsAppUrl(params: {
  phone: string
  message: string
  defaultCountryCode?: string
}): { ok: true; url: string; normalized: NormalizedWhatsAppPhone } | { ok: false; error: string } {
  const normalized = normalizeWhatsappPhone(
    params.phone,
    params.defaultCountryCode ?? "91"
  )
  if (!normalized.valid) {
    return {
      ok: false,
      error: normalized.error || "Invalid phone number for WhatsApp.",
    }
  }
  const text = params.message.trim()
  const url = text
    ? `https://wa.me/${normalized.digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${normalized.digits}`
  return { ok: true, url, normalized }
}
