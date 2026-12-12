import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer from "nodemailer";
import { InvitationMailer } from "../src/events/invitation-mailer";
import {
  InvitationEmail,
  invitationEmail,
} from "../src/events/invitation-email";

const data: InvitationEmail = {
  guestName: "Guest",
  inviterName: "Host",
  title: "Wedding",
  description: "Join us",
  startDate: new Date("2027-01-01T10:00:00Z"),
  endDate: new Date("2027-01-01T12:00:00Z"),
  timezone: "Asia/Kolkata",
  team: "BRIDE",
  reminderMinutes: 60,
  joinUrl: "https://example.com/invitations/join#private-token",
};
const settings = {
  RESEND_API_KEY: "re_test_secret",
  EMAIL_FROM: "Host <events@example.com>",
  SMTP_HOST: "smtp.gmail.com",
  SMTP_FROM: "host@gmail.com",
  SMTP_USER: "host@gmail.com",
  SMTP_PASSWORD: "smtp-secret",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
};
const mailer = (values: Record<string, string> = settings) =>
  new InvitationMailer(new ConfigService(values));

describe("Invitation mail transport", () => {
  let fetchMock: jest.SpyInstance;
  let smtpMock: jest.SpyInstance;
  let warn: jest.SpyInstance;
  const sendMail = jest.fn();
  const close = jest.fn();
  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, "fetch");
    smtpMock = jest
      .spyOn(nodemailer, "createTransport")
      .mockReturnValue({ sendMail, close } as any);
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    sendMail.mockReset();
    close.mockReset();
  });
  afterEach(() => jest.restoreAllMocks());

  it("uses HTTPS when configured even if old SMTP settings remain", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ id: "email-id" })),
    );
    await mailer().send("guest@example.com", data);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(options).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "Bearer re_test_secret",
        "Content-Type": "application/json",
      },
    });
    expect(JSON.parse(options.body)).toEqual({
      from: settings.EMAIL_FROM,
      to: ["guest@example.com"],
      ...invitationEmail(data),
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(smtpMock).not.toHaveBeenCalled();
  });

  it.each([401, 403, 429, 500])(
    "rejects HTTP %s without SMTP fallback or secret logging",
    async (status) => {
      fetchMock.mockResolvedValue(
        new Response("private provider response", { status }),
      );
      await expect(mailer().send("guest@example.com", data)).rejects.toThrow(
        "Invitation email could not be sent",
      );
      expect(warn).toHaveBeenCalledWith(
        `Resend invitation request rejected: HTTP ${status}`,
      );
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(
        /private provider|re_test_secret|guest@example|private-token/,
      );
      expect(smtpMock).not.toHaveBeenCalled();
    },
  );

  it("propagates a timeout safely without sending through SMTP", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("private timeout details", "TimeoutError"),
    );
    await expect(mailer().send("guest@example.com", data)).rejects.toThrow(
      "Invitation email could not be sent",
    );
    expect(smtpMock).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      "private timeout details",
    );
  });

  it("does not report success without provider acceptance", async () => {
    fetchMock.mockResolvedValue(new Response("{}"));
    await expect(mailer().send("guest@example.com", data)).rejects.toThrow(
      "Invitation email could not be sent",
    );
  });

  it("requires the API sender even when an SMTP sender exists", async () => {
    await expect(
      mailer({ ...settings, EMAIL_FROM: " " }).send("guest@example.com", data),
    ).rejects.toThrow("EMAIL_FROM");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(smtpMock).not.toHaveBeenCalled();
  });

  it("preserves SMTP delivery when no API key is configured", async () => {
    sendMail.mockResolvedValue({ accepted: ["guest@example.com"] });
    await mailer({ ...settings, RESEND_API_KEY: "" }).send(
      "guest@example.com",
      data,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(smtpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 587,
        secure: false,
        requireTLS: true,
      }),
    );
    expect(sendMail).toHaveBeenCalledWith({
      from: settings.SMTP_FROM,
      to: "guest@example.com",
      ...invitationEmail(data),
    });
    expect(close).toHaveBeenCalled();
  });

  it("still rejects an unconfigured mailer", () => {
    expect(() => mailer({}).assertConfigured()).toThrow("not configured");
  });
  const gmailSettings = {
    ...settings,
    GMAIL_CLIENT_ID: "gmail-client",
    GMAIL_CLIENT_SECRET: "gmail-secret",
    GMAIL_REFRESH_TOKEN: "gmail-refresh-secret",
    GMAIL_FROM: "sender@gmail.com",
  };
  const tokenResponse = () =>
    new Response(JSON.stringify({ access_token: "gmail-access-secret" }));

  it("sends MIME over Gmail HTTPS before Resend or SMTP, preserving the invitation", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "gmail-message" })),
      );
    await mailer(gmailSettings).send("guest@example.com", data);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [tokenUrl, tokenOptions] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(tokenOptions.body)).toEqual({
      client_id: "gmail-client",
      client_secret: "gmail-secret",
      refresh_token: "gmail-refresh-secret",
      grant_type: "refresh_token",
    });
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    );
    expect(options.headers.Authorization).toBe("Bearer gmail-access-secret");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    const raw = JSON.parse(options.body).raw;
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    const mime = Buffer.from(raw, "base64url").toString("utf8");
    expect(mime).toContain("From: sender@gmail.com");
    expect(mime).toContain("To: guest@example.com");
    expect(mime).toContain("Subject: You're invited: Wedding");
    expect(mime).toContain("multipart/alternative");
    expect(mime).toContain("text/plain; charset=utf-8");
    expect(mime).toContain("text/html; charset=utf-8");
    expect(mime.replace(/=\r\n/g, "")).toContain(data.joinUrl);
    expect(smtpMock).not.toHaveBeenCalled();
  });

  it.each(["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_FROM"])(
    "fails closed when Gmail is selected but %s is missing",
    async (key) => {
      await expect(
        mailer({ ...gmailSettings, [key]: " " }).send(
          "guest@example.com",
          data,
        ),
      ).rejects.toThrow(key);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(smtpMock).not.toHaveBeenCalled();
    },
  );

  it("rejects expired authorization without trying another provider or leaking credentials", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("private token response", { status: 400 }),
    );
    await expect(
      mailer(gmailSettings).send("guest@example.com", data),
    ).rejects.toThrow("could not be sent");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Gmail authorization rejected: HTTP 400"),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(
      /private token|gmail-secret|gmail-refresh-secret/,
    );
    expect(smtpMock).not.toHaveBeenCalled();
  });

  it.each([401, 403, 429, 500])(
    "rejects Gmail HTTP %s without fallback",
    async (status) => {
      fetchMock
        .mockResolvedValueOnce(tokenResponse())
        .mockResolvedValueOnce(new Response("private response", { status }));
      await expect(
        mailer(gmailSettings).send("guest@example.com", data),
      ).rejects.toThrow("could not be sent");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(smtpMock).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          `Gmail invitation request rejected: HTTP ${status}`,
        ),
      );
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(
        /private response|gmail-access-secret|private-token|guest@example/,
      );
    },
  );

  it("does not retry an ambiguous Gmail delivery timeout", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse())
      .mockRejectedValueOnce(
        new DOMException("secret request contents", "TimeoutError"),
      );
    await expect(
      mailer(gmailSettings).send("guest@example.com", data),
    ).rejects.toThrow("could not be sent");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(smtpMock).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      "secret request contents",
    );
  });

  it("requires an access token before sending", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}"));
    await expect(
      mailer(gmailSettings).send("guest@example.com", data),
    ).rejects.toThrow("could not be sent");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("requires Gmail to confirm message acceptance", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(new Response("{}"));
    await expect(
      mailer(gmailSettings).send("guest@example.com", data),
    ).rejects.toThrow("could not be sent");
  });
});
