import "reflect-metadata";
import { Test } from "@nestjs/testing";
import {
  INestApplication,
  ValidationPipe,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import { getModelToken } from "@nestjs/mongoose";
import { JwtService } from "@nestjs/jwt";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Model } from "mongoose";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { InvitationMailer } from "../src/events/invitation-mailer";
import { CalendarService } from "../src/google-calendar/calendar.service";
import {
  invitationEmail,
  InvitationEmail,
} from "../src/events/invitation-email";

const origin = "http://localhost:3000";
const secret = "invitation-tests-access-secret-at-least-32-characters";
const password = "InvitationTest123";
describe("Event email invitations with real MongoDB", () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let host: string[];
  let bride: string[];
  let groom: string[];
  let eventId: string;
  let invitations: Model<any>;
  const mailer = { assertConfigured: jest.fn(), send: jest.fn() };
  const call = (
    method: "get" | "post" | "delete",
    path: string,
    cookies?: string[],
  ) => {
    const req = request(app.getHttpServer())
      [method](path)
      .set("Origin", origin);
    return cookies ? req.set("Cookie", cookies) : req;
  };
  async function register(email: string, team: string) {
    const result = await call("post", "/auth/register")
      .send({ fullName: email.split("@")[0], email, password, team })
      .expect(201);
    return (result.headers["set-cookie"] as unknown as string[]).map(
      (c) => c.split(";")[0],
    );
  }
  const token = (index = 0) =>
    (mailer.send.mock.calls[index][1] as InvitationEmail).joinUrl.split("#")[1];
  const invite = (email: string, cookies = host) =>
    call("post", `/events/${eventId}/invitations`, cookies).send({ email });
  const accept = (value: string, cookies = bride) =>
    call("post", "/invitations/accept", cookies).send({ token: value });
  beforeAll(async () => {
    // Test the persistent per-invitation cooldown without the separate IP quota
    // carrying over between cases in this single-process integration suite.
    jest.spyOn(ThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    mongo = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongo.getUri();
    process.env.FRONTEND_URL = origin;
    process.env.JWT_ACCESS_SECRET = secret;
    process.env.JWT_REFRESH_SECRET =
      "invitation-test-refresh-secret-at-least-32-characters";
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "b".repeat(64);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(InvitationMailer)
      .useValue(mailer)
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    app.get(CalendarService).onModuleDestroy();
    for (const model of [
      "User",
      "Participant",
      "Session",
      "SyncJob",
      "Invitation",
    ])
      await app.get<Model<any>>(getModelToken(model)).init();
    invitations = app.get(getModelToken("Invitation"));
    host = await register("host@example.com", "GROOM");
    bride = await register("bride@example.com", "BRIDE");
    groom = await register("groom@example.com", "GROOM");
  });
  beforeEach(async () => {
    mailer.send.mockReset().mockResolvedValue(undefined);
    mailer.assertConfigured.mockReset();
    const result = await call("post", "/events", host)
      .send({
        title: "A celebration for everyone",
        description: "Bring your dancing shoes",
        startDate: new Date(Date.now() + 30 * 60000).toISOString(),
        endDate: new Date(Date.now() + 90 * 60000).toISOString(),
        timezone: "Asia/Kolkata",
        location: "Garden venue",
        reminderMinutes: 60,
      })
      .expect(201);
    eventId = result.body._id;
  });
  afterAll(async () => {
    if (app) await app.close();
    if (mongo) await mongo.stop();
    jest.restoreAllMocks();
  });

  const inviteInApp = (email: string, cookies = host) =>
    call("post", `/events/${eventId}/invitations/in-app`, cookies).send({
      email,
    });

  it("creates private in-app invitations without any email configuration, accepts once and queues participation", async () => {
    mailer.assertConfigured.mockImplementation(() => {
      throw new ServiceUnavailableException("No mail provider");
    });
    await inviteInApp("BRIDE@example.com").expect(201);
    await inviteInApp("bride@example.com").expect(201);
    expect(
      await invitations.countDocuments({ eventId, email: "bride@example.com" }),
    ).toBe(1);
    expect(mailer.assertConfigured).not.toHaveBeenCalled();
    expect(mailer.send).not.toHaveBeenCalled();
    const inbox = await call("get", "/invitations", bride).expect(200);
    const invitation = inbox.body.find((row: any) => row.event._id === eventId);
    expect(invitation).toMatchObject({
      inviterName: "host",
      event: { title: "A celebration for everyone", team: "GROOM" },
    });
    const id = invitation._id;
    const otherInbox = await call("get", "/invitations", groom).expect(200);
    expect(otherInbox.body.some((row: any) => row._id === id)).toBe(false);
    await call("get", "/invitations").expect(401);
    await call("post", `/invitations/${id}/accept`, groom).expect(400);
    await call("post", `/invitations/${id}/accept`).expect(401);
    await call("post", `/invitations/${id}/accept`, bride)
      .set("Origin", "https://untrusted.example")
      .expect(403);
    await call("post", `/invitations/${id}/accept`, bride).expect(201);
    await call("post", `/invitations/${id}/accept`, bride).expect(201);
    const participants = await call(
      "get",
      `/events/${eventId}/participants`,
      host,
    ).expect(200);
    expect(
      participants.body.filter(
        (row: any) => row.userId.fullName === "bride",
      ),
    ).toHaveLength(1);
    const after = await call("get", "/invitations", bride).expect(200);
    expect(after.body.some((row: any) => row._id === id)).toBe(false);
    expect((await invitations.findById(id)).acceptedAt).toBeTruthy();
    await inviteInApp("bride@example.com").expect(409);
  });

  it("allows an in-app invitation to appear after registration with the invited address", async () => {
    await inviteInApp("later-guest@example.com").expect(201);
    const later = await register("later-guest@example.com", "BRIDE");
    const inbox = await call("get", "/invitations", later).expect(200);
    expect(inbox.body).toHaveLength(1);
    expect(inbox.body[0].event._id).toBe(eventId);
    await call(
      "post",
      `/invitations/${inbox.body[0]._id}/accept`,
      later,
    ).expect(201);
  });

  it("restricts in-app creation to the owning team and validates the recipient", async () => {
    await inviteInApp("groom@example.com", bride).expect(403);
    await inviteInApp("invalid-email").expect(400);
    await call("post", `/events/${eventId}/invitations/in-app`)
      .send({ email: "bride@example.com" })
      .expect(401);
    await call("post", `/invitations/invalid/accept`, bride).expect(400);
    await invite("bride@example.com").expect(201);
    const emailOnly = await invitations.findOne({
      eventId,
      email: "bride@example.com",
    });
    await call("post", `/invitations/${emailOnly._id}/accept`, bride).expect(
      400,
    );
  });

  it("hides ended and deleted events and refuses accepting their invitations", async () => {
    await inviteInApp("bride@example.com").expect(201);
    const invitation = await invitations.findOne({
      eventId,
      email: "bride@example.com",
    });
    const events = app.get<Model<any>>(getModelToken("Event"));
    await events.updateOne(
      { _id: eventId },
      { endDate: new Date(Date.now() - 1000) },
    );
    let inbox = await call("get", "/invitations", bride).expect(200);
    expect(
      inbox.body.some((row: any) => row._id === String(invitation._id)),
    ).toBe(false);
    await call("post", `/invitations/${invitation._id}/accept`, bride).expect(
      400,
    );
    await inviteInApp("groom@example.com").expect(400);
    await events.updateOne(
      { _id: eventId },
      { endDate: new Date(Date.now() + 60000), deletedAt: new Date() },
    );
    inbox = await call("get", "/invitations", bride).expect(200);
    expect(
      inbox.body.some((row: any) => row._id === String(invitation._id)),
    ).toBe(false);
    await call("post", `/invitations/${invitation._id}/accept`, bride).expect(
      404,
    );
  });

  it("invites either team and unregistered addresses; restricts sending to the owning team", async () => {
    await invite("bride@example.com", bride).expect(403);
    await call("post", `/events/${eventId}/invitations`)
      .send({ email: "bride@example.com" })
      .expect(401);
    await invite("not-an-email").expect(400);
    await call("post", `/events/${eventId}/invitations`, host)
      .set("Origin", "https://untrusted.example")
      .send({ email: "bride@example.com" })
      .expect(403);
    await invite("BRIDE@example.com").expect(201);
    await invite("groom@example.com").expect(201);
    await invite("new-guest@example.com").expect(201);
    expect(mailer.send.mock.calls.map((c) => c[0])).toEqual([
      "bride@example.com",
      "groom@example.com",
      "new-guest@example.com",
    ]);
    expect(mailer.send.mock.calls[0][1]).toMatchObject({
      title: "A celebration for everyone",
      timezone: "Asia/Kolkata",
      reminderMinutes: 60,
    });
    const list = await call(
      "get",
      `/events/${eventId}/invitations`,
      host,
    ).expect(200);
    expect(list.body).toHaveLength(3);
    expect(list.body.map((i: any) => i.email)).toContain(
      "new-guest@example.com",
    );
    const other = await call(
      "get",
      `/events/${eventId}/invitations`,
      bride,
    ).expect(200);
    expect(other.body.every((i: any) => i.email === undefined)).toBe(true);
    expect(
      (await call("get", `/events/${eventId}/participants`, host)).body,
    ).toHaveLength(1);
    await accept(token(1), groom).expect(201);
  });

  it("deduplicates concurrent sends, supports resends and preserves reminder/calendar participation", async () => {
    const responses = await Promise.all([
      invite("bride@example.com"),
      invite("bride@example.com"),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 429]);
    expect(mailer.send).toHaveBeenCalledTimes(1);
    const first = token();
    await invite("bride@example.com").expect(429);
    await invitations.updateOne(
      { eventId },
      { lastAttemptAt: new Date(Date.now() - 61000) },
    );
    await invite("bride@example.com").expect(201);
    expect(await invitations.countDocuments({ eventId })).toBe(1);
    expect((await invitations.findOne({ eventId }))!.sendCount).toBe(2);
    await accept(first, host).expect(403);
    const accepted = await Promise.all([accept(first), accept(token(1))]);
    expect(accepted.every((r) => r.status === 201)).toBe(true);
    await accept(first).expect(201);
    const participants = (
      await call("get", `/events/${eventId}/participants`, host)
    ).body;
    expect(participants).toHaveLength(2);
    expect(
      (await call("get", `/events/${eventId}/invitations`, host)).body,
    ).toEqual([]);
    const guest = participants.find((p: any) => p.userId.team === "BRIDE");
    expect(
      await app
        .get<Model<any>>(getModelToken("SyncJob"))
        .countDocuments({ participantId: guest._id }),
    ).toBe(1);
    const reminders = await call("get", "/events/reminders", bride).expect(200);
    expect(reminders.body.items.some((e: any) => e._id === eventId)).toBe(true);
    const joined = await call("get", "/events/joined", bride).expect(200);
    expect(joined.body.items.some((e: any) => e._id === eventId)).toBe(true);
    await invite("bride@example.com").expect(409);
    expect(mailer.send).toHaveBeenCalledTimes(2);
  });

  it("lets a new guest register with the invited email and join", async () => {
    const email = "register-after-invite@example.com";
    await invite(email).expect(201);
    const guest = await register(email, "BRIDE");
    await accept(token(), guest).expect(201);
    const people = await call(
      "get",
      `/events/${eventId}/participants`,
      host,
    ).expect(200);
    expect(people.body).toHaveLength(2);
    expect(
      (await call("get", `/events/${eventId}/invitations`, host)).body,
    ).toEqual([]);
  });

  it("keeps failed delivery visible and permits a later retry", async () => {
    mailer.send.mockRejectedValueOnce(new Error("SMTP unavailable"));
    await invite("bride@example.com").expect(503);
    const failed = await invitations.findOne({ eventId });
    expect(failed).toMatchObject({ deliveryStatus: "FAILED", sendCount: 0 });
    expect(failed!.lastSentAt).toBeUndefined();
    await invite("bride@example.com").expect(429);
    await invitations.updateOne(
      { eventId },
      { lastAttemptAt: new Date(Date.now() - 61000) },
    );
    await invite("bride@example.com").expect(201);
    expect(await invitations.findOne({ eventId })).toMatchObject({
      deliveryStatus: "SENT",
      sendCount: 1,
    });
  });

  it("does not claim to send an invitation when SMTP is unconfigured", async () => {
    mailer.assertConfigured.mockImplementationOnce(() => {
      throw new ServiceUnavailableException(
        "Invitation email is not configured yet",
      );
    });
    await invite("bride@example.com").expect(503);
    expect(await invitations.countDocuments({ eventId })).toBe(0);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it("rejects expired, tampered, wrong-purpose and deleted-event links", async () => {
    await invite("bride@example.com").expect(201);
    const invitation = await invitations.findOne({ eventId });
    const jwt = app.get(JwtService);
    const expired = jwt.sign(
      { invitationId: String(invitation!._id), purpose: "event-invitation" },
      { secret, audience: "event-invitation", expiresIn: -1 },
    );
    await accept(expired).expect(400);
    const wrongPurpose = jwt.sign(
      { invitationId: String(invitation!._id), purpose: "google-calendar" },
      { secret, audience: "event-invitation" },
    );
    await accept(wrongPurpose).expect(400);
    await accept(token() + "broken").expect(400);
    await call("get", "/invitations/accept", bride).expect(404);
    await call("post", "/invitations/accept")
      .send({ token: token() })
      .expect(401);
    await call("delete", `/events/${eventId}`, host).expect(200);
    await accept(token()).expect(404);
    await invite("bride@example.com").expect(404);
  });

  it("supports ordinary joins, leaving and reinvitation without duplicate participants", async () => {
    await invite("bride@example.com").expect(201);
    await call("post", `/events/${eventId}/join`, bride).expect(201);
    await accept(token()).expect(201);
    expect(
      (await call("get", `/events/${eventId}/invitations`, host)).body,
    ).toEqual([]);
    await call("delete", `/events/${eventId}/leave`, bride).expect(200);
    expect(
      (await call("get", `/events/${eventId}/invitations`, host)).body,
    ).toHaveLength(1);
    await invitations.updateOne(
      { eventId },
      { lastAttemptAt: new Date(Date.now() - 61000) },
    );
    await invite("bride@example.com").expect(201);
    await accept(token(1)).expect(201);
    expect(
      (await call("get", `/events/${eventId}/participants`, host)).body,
    ).toHaveLength(2);
  });

  it("refuses invitations and acceptance after an event ends", async () => {
    await invite("bride@example.com").expect(201);
    await app
      .get<Model<any>>(getModelToken("Event"))
      .updateOne({ _id: eventId }, { endDate: new Date(Date.now() - 1000) });
    await invite("groom@example.com").expect(400);
    await accept(token()).expect(400);
  });
});

describe("Invitation email template", () => {
  it("includes local dates, venue/map, reminder and join link in HTML and plain text; escapes content", () => {
    const data: InvitationEmail = {
      guestName: "Guest <script>",
      inviterName: "Host & family",
      title: "Wedding <b>party</b>",
      description: 'Dinner & dancing <img src=x onerror="alert(1)">',
      startDate: new Date("2027-02-15T04:30:00Z"),
      endDate: new Date("2027-02-15T06:30:00Z"),
      timezone: "Asia/Kolkata",
      team: "BRIDE",
      location: "Garden venue",
      locationPin: { lat: 23, lng: 72 },
      reminderMinutes: 60,
      joinUrl: "https://example.com/invitations/join#signed-token",
    };
    const result = invitationEmail(data);
    expect(result.html).toContain("10:00");
    expect(result.html).toContain("12:00");
    expect(result.html).toContain("&lt;script&gt;");
    expect(result.html).not.toContain("<img src=x");
    for (const content of [result.html, result.text]) {
      expect(content).toContain("Asia/Kolkata");
      expect(content).toContain("Garden venue");
      expect(content).toContain("query=23%2C72");
      expect(content).toContain("1 hour before");
      expect(content).toContain(data.joinUrl);
    }
    expect(invitationEmail({ ...data, reminderMinutes: 0 }).text).toContain(
      "No reminder",
    );
  });
});
