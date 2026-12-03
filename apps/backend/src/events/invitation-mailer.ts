import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer from "nodemailer";
import { invitationEmail, InvitationEmail } from "./invitation-email";

@Injectable()
export class InvitationMailer {
  constructor(private config: ConfigService) {}

  assertConfigured() {
    if (!this.config.get("SMTP_HOST") || !this.config.get("SMTP_FROM"))
      throw new ServiceUnavailableException(
        "Invitation email is not configured yet",
      );
  }

  async send(email: string, data: InvitationEmail) {
    this.assertConfigured();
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
