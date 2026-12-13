export function isEmailDeliveryConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()
  )
}

export async function sendPasswordResetEmail(params: {
  to: string
  userName: string
  resetUrl: string
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim()

  if (!apiKey || !from) {
    throw new Error("EMAIL_PROVIDER_NOT_CONFIGURED")
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: "Reset your MANHAR account password",
      html: `
        <div style="font-family: Georgia, serif; background:#F8F5EC; padding:32px; color:#1C2321;">
          <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #E5DFCF; border-radius:16px; padding:28px;">
            <p style="margin:0; font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#063D2E; font-family:sans-serif; font-weight:700;">MANHAR · Style. Loyalty. Rewards.</p>
            <h1 style="margin:12px 0 8px; font-size:22px; color:#063D2E;">Password Reset Request</h1>
            <p style="font-family:sans-serif; font-size:14px; line-height:1.6; color:#5B6662;">
              Namaste ${params.userName.replace(/[<>&"]/g, "")}, we received a request to reset your MANHAR password.
            </p>
            <p style="margin:24px 0;">
              <a href="${params.resetUrl}" style="display:inline-block; background:#063D2E; color:#F8F5EC; text-decoration:none; padding:12px 22px; border-radius:10px; font-family:sans-serif; font-size:14px; font-weight:600;">
                Reset Password
              </a>
            </p>
            <p style="font-family:sans-serif; font-size:12px; color:#7A847F;">
              If you did not request this reset, you may safely ignore this email. This link expires automatically.
            </p>
          </div>
        </div>
      `,
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => "Resend API error")
    console.error("[sendPasswordResetEmail] Delivery failed:", res.status, errText)
    throw new Error("EMAIL_DELIVERY_FAILED")
  }
}
