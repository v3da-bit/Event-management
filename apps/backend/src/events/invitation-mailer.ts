import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { invitationEmail, InvitationEmail } from "./invitation-email";

@Injectable()
export class InvitationMailer {
  private readonly logger = new Logger(InvitationMailer.name);
  constructor(private config: ConfigService) {}

  assertConfigured() {
    if (this.config.get<string>("GMAIL_REFRESH_TOKEN")?.trim()) {
      for (const key of [
        "GMAIL_CLIENT_ID",
        "GMAIL_CLIENT_SECRET",
        "GMAIL_FROM",
      ])
        if (!this.config.get<string>(key)?.trim())
          throw new ServiceUnavailableException(
            `Gmail invitations require ${key}`,
          );
      return;
    }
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
    if (this.config.get<string>("GMAIL_REFRESH_TOKEN")?.trim())
      return this.sendGmail(email, data);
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

  private async sendGmail(email: string, data: InvitationEmail) {
    let stage = "authorization";
    try {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: this.config.getOrThrow<string>("GMAIL_CLIENT_ID").trim(),
          client_secret: this.config
            .getOrThrow<string>("GMAIL_CLIENT_SECRET")
            .trim(),
          refresh_token: this.config
            .getOrThrow<string>("GMAIL_REFRESH_TOKEN")
            .trim(),
          grant_type: "refresh_token",
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!tokenResponse.ok) {
        this.logger.warn(
          `Gmail authorization rejected: HTTP ${tokenResponse.status}; reauthorize the sender if its token expired or was revoked`,
        );
        throw new Error("Gmail authorization failed");
      }
      const token = (await tokenResponse.json()) as {
        access_token?: unknown;
      } | null;
      if (
        !token ||
        typeof token.access_token !== "string" ||
        !token.access_token
      )
        throw new Error("Gmail access token missing");

      stage = "delivery";
      // Use the existing MIME builder to preserve Unicode, HTML, text and header safety.
      const message = await new MailComposer({
        from: this.config.getOrThrow<string>("GMAIL_FROM").trim(),
        to: email,
        ...invitationEmail(data),
        disableFileAccess: true,
        disableUrlAccess: true,
      })
        .compile()
        .build();
      const response = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ raw: message.toString("base64url") }),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (!response.ok) {
        this.logger.warn(
          `Gmail invitation request rejected: HTTP ${response.status}; check Gmail API enablement, gmail.send permission and sending limits`,
        );
        throw new Error("Gmail rejected invitation");
      }
      const result = (await response.json()) as { id?: unknown } | null;
      if (!result || typeof result.id !== "string" || !result.id)
        throw new Error("Gmail did not confirm acceptance");
    } catch {
      // Never log Google's response body or exception: they may contain credentials.
      // No automatic retry/fallback after a timeout, since Gmail may have accepted it.
      this.logger.warn(`Gmail invitation ${stage} failed`);
      throw new ServiceUnavailableException(
        "Invitation email could not be sent",
      );
    }
  }
}
