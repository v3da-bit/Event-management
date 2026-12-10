import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer from "nodemailer";
import { invitationEmail, InvitationEmail } from "./invitation-email";

@Injectable()
export class InvitationMailer {
  private readonly logger = new Logger(InvitationMailer.name);
  constructor(private config: ConfigService) {}

  assertConfigured() {
    if (this.config.get<string>("RESEND_API_KEY")?.trim()) {
      if (!this.config.get<string>("EMAIL_FROM")?.trim())
        throw new ServiceUnavailableException(
          "Invitation email requires EMAIL_FROM for Resend",
        );
      return;
    }
    if (!this.config.get("SMTP_HOST") || !this.config.get("SMTP_FROM"))
      throw new ServiceUnavailableException(
        "Invitation email is not configured yet",
      );
  }

  async send(email: string, data: InvitationEmail) {
    this.assertConfigured();
    const apiKey = this.config.get<string>("RESEND_API_KEY")?.trim();
    if (apiKey) {
      // HTTPS works on Render Free, where outbound SMTP ports are blocked.
      // Do not fall back to SMTP after an ambiguous API failure: it may duplicate mail.
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: this.config.getOrThrow<string>("EMAIL_FROM").trim(),
            to: [email],
            ...invitationEmail(data),
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) {
          // Never log provider bodies, credentials, recipients, or invitation tokens.
          this.logger.warn(
            `Resend invitation request rejected: HTTP ${response.status}`,
          );
          throw new Error("Resend rejected invitation");
        }
        const result = (await response.json()) as { id?: unknown } | null;
        if (!result || typeof result.id !== "string" || !result.id)
          throw new Error("Resend did not confirm acceptance");
        return;
      } catch {
        this.logger.warn(
          "Resend invitation delivery failed; check provider status and configuration",
        );
        throw new ServiceUnavailableException(
          "Invitation email could not be sent",
        );
      }
    }
    const secure = this.config.get("SMTP_SECURE") === "true";
    const port = Number(this.config.get("SMTP_PORT") || (secure ? 465 : 587));
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new ServiceUnavailableException(
        "Invitation email is not configured correctly",
      );
    const user = this.config.get<string>("SMTP_USER");
    const transport = nodemailer.createTransport({
      host: this.config.getOrThrow<string>("SMTP_HOST"),
      port,
      secure,
      requireTLS: !secure,
      ...(user
        ? {
            auth: {
              user,
              pass: this.config.getOrThrow<string>("SMTP_PASSWORD"),
            },
          }
        : {}),
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    try {
      const result = await transport.sendMail({
        from: this.config.getOrThrow<string>("SMTP_FROM"),
        to: email,
        ...invitationEmail(data),
      });
      if (!result.accepted.length) throw new Error("Recipient rejected");
    } finally {
      transport.close();
    }
  }
}
