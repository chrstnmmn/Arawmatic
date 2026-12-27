// Optional Backup Email hook (Resend or Brevo). Cleanly no-ops until API key secret is added.
import type { WorkerRuntimeEnv } from "./security";

export interface EmailSendResult {
  sent: boolean;
  provider?: "resend" | "brevo";
  reason?: string;
}

export function isEmailProviderConfigured(env: WorkerRuntimeEnv): boolean {
  return Boolean(env.RESEND_API_KEY || env.BREVO_API_KEY);
}

export async function sendBackupEmail(
  env: WorkerRuntimeEnv,
  toEmail: string,
  subject: string,
  bodyText: string
): Promise<EmailSendResult> {
  const cleaned = toEmail.trim();
  if (!cleaned || !cleaned.includes("@")) {
    return { sent: false, reason: "invalid_recipient" };
  }

  const fromHeader = env.EMAIL_FROM || "Arawmatic Alerts <alerts@arawmatic.local>";

  if (env.RESEND_API_KEY) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [cleaned],
          subject,
          text: bodyText,
        }),
      });
      if (!resp.ok) {
        return { sent: false, provider: "resend", reason: `http_${resp.status}` };
      }
      return { sent: true, provider: "resend" };
    } catch (err) {
      return {
        sent: false,
        provider: "resend",
        reason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (env.BREVO_API_KEY) {
    const emailOnly = fromHeader.match(/<([^>]+)>/)?.[1] || fromHeader;
    try {
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": env.BREVO_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "Arawmatic Alerts", email: emailOnly },
          to: [{ email: cleaned }],
          subject,
          textContent: bodyText,
        }),
      });
      if (!resp.ok) {
        return { sent: false, provider: "brevo", reason: `http_${resp.status}` };
      }
      return { sent: true, provider: "brevo" };
    } catch (err) {
      return {
        sent: false,
        provider: "brevo",
        reason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return { sent: false, reason: "provider_not_configured" };
}
