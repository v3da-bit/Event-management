import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { EventsService } from "./events.service";
import { InvitationMailer } from "./invitation-mailer";
import { validId } from "../auth/security";

@Injectable()
export class InvitationsService {
  private logger = new Logger(InvitationsService.name);
  constructor(
    @InjectModel("Invitation") private invitations: Model<any>,
    @InjectModel("User") private users: Model<any>,
    @InjectModel("Participant") private participants: Model<any>,
    private events: EventsService,
    private mailer: InvitationMailer,
    private jwt: JwtService,
    private config: ConfigService,
  ) {}

  async inviteInApp(eventId: string, address: string, actor: any) {
    const event = await this.events.own(eventId, actor);
    if (event.endDate <= new Date())
      throw new BadRequestException("This event has ended");
    const email = address.trim().toLowerCase();
    const guest = await this.users.findOne({ email });
    if (
      guest &&
      (await this.participants.exists({
        eventId,
        userId: guest._id,
        active: true,
      }))
    )
      throw new ConflictException("This user has already joined the event");
    const update = {
      $set: { inApp: true, invitedBy: actor._id },
      $unset: { acceptedAt: 1 },
    };
    try {
      await this.invitations.updateOne({ eventId, email }, update, {
        upsert: true,
      });
    } catch (error: any) {
      if (error.code !== 11000) throw error;
      // A concurrent invite created the unique event/recipient row first.
      await this.invitations.updateOne({ eventId, email }, update);
    }
    return { message: "In-app invitation sent" };
  }

  async inbox(actor: any) {
    const rows = await this.invitations
      .find({
        email: actor.email.toLowerCase(),
        inApp: true,
        acceptedAt: { $exists: false },
      })
      .populate({
        path: "eventId",
        match: { deletedAt: null, endDate: { $gt: new Date() } },
        select: "title description team startDate endDate timezone location",
      })
      .populate({ path: "invitedBy", select: "fullName" })
      .sort({ createdAt: -1 })
      .lean();
    const joined = new Set(
      (
        await this.participants
          .find({ userId: actor._id, active: true })
          .distinct("eventId")
      ).map(String),
    );
    return rows
      .filter((row) => row.eventId && !joined.has(String(row.eventId._id)))
      .map((row) => ({
        _id: String(row._id),
        inviterName: row.invitedBy?.fullName || "The event team",
        event: row.eventId,
      }));
  }

  async acceptInApp(id: string, actor: any) {
    validId(id);
    const invitation = await this.invitations.findOne({
      _id: id,
      inApp: true,
      email: actor.email.toLowerCase(),
    });
    if (!invitation)
      throw new BadRequestException(
        "This invitation is not available for your account",
      );
    return this.acceptInvitation(invitation, actor);
  }

  async invite(eventId: string, address: string, actor: any) {
    const event = await this.events.own(eventId, actor);
    if (event.endDate <= new Date())
      throw new BadRequestException("This event has ended");
    const email = address.trim().toLowerCase();
    const guest = await this.users.findOne({ email });
    if (
      guest &&
      (await this.participants.exists({
        eventId,
        userId: guest._id,
        active: true,
      }))
    )
      throw new ConflictException("This user has already joined the event");
    this.mailer.assertConfigured();
    // One persistent invitation per address/event, including concurrent requests.
    try {
      await this.invitations.updateOne(
        { eventId, email },
        {
          $setOnInsert: { invitedBy: actor._id, sendCount: 0 },
        },
        { upsert: true },
      );
    } catch (error: any) {
      if (error.code !== 11000) throw error;
    }
    const now = new Date();
    const invitation = await this.invitations.findOneAndUpdate(
      {
        eventId,
        email,
        $or: [
          { lastAttemptAt: { $exists: false } },
          { lastAttemptAt: { $lte: new Date(now.getTime() - 60000) } },
        ],
      },
      {
        $set: {
          lastAttemptAt: now,
          invitedBy: actor._id,
          deliveryStatus: "SENDING",
        },
      },
      { new: true },
    );
    if (!invitation)
      throw new HttpException(
        "Please wait one minute before resending this invitation",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const token = this.jwt.sign(
      { invitationId: String(invitation._id), purpose: "event-invitation" },
      {
        secret: this.config.getOrThrow("JWT_ACCESS_SECRET"),
        expiresIn: Math.max(
          1,
          Math.min(
            7 * 86400,
            Math.floor((event.endDate.getTime() - now.getTime()) / 1000),
          ),
        ),
        audience: "event-invitation",
      },
    );
    // The fragment keeps the invitation token out of server request URLs and referrers.
    const joinUrl = `${this.config.getOrThrow<string>("FRONTEND_URL").replace(/\/$/, "")}/invitations/join#${token}`;
    try {
      await this.mailer.send(email, {
        guestName: guest?.fullName || "there",
        inviterName: actor.fullName,
        title: event.title,
        description: event.description,
        startDate: event.startDate,
        endDate: event.endDate,
        timezone: event.timezone,
        location: event.location,
        locationPin: event.locationPin,
        team: event.team,
        reminderMinutes: event.reminderMinutes ?? 1440,
        joinUrl,
      });
    } catch {
      await this.invitations.updateOne(
        { _id: invitation._id, lastAttemptAt: now },
        { deliveryStatus: "FAILED" },
      );
      this.logger.warn(`Invitation email failed: ${invitation._id}`);
      throw new ServiceUnavailableException(
        "The invitation email could not be sent. Please try again in one minute.",
      );
    }
    await this.invitations.updateOne(
      { _id: invitation._id, lastAttemptAt: now },
      {
        $set: { deliveryStatus: "SENT", lastSentAt: new Date() },
        $inc: { sendCount: 1 },
      },
    );
    return {
      message: "Invitation email sent",
      invitationId: String(invitation._id),
    };
  }

  async list(eventId: string, actor: any) {
    const event = await this.events.get(eventId);
    const rows = await this.invitations
      .find({ eventId })
      .sort({ createdAt: 1 })
      .lean();
    const guests = await this.users
      .find({ email: { $in: rows.map((r) => r.email) } })
      .select("_id fullName email team profileImage")
      .lean();
    const joined = new Set(
      (
        await this.participants
          .find({ eventId, active: true })
          .distinct("userId")
      ).map(String),
    );
    return rows.flatMap((row) => {
      const guest = guests.find((g) => g.email === row.email);
      if (guest && joined.has(String(guest._id))) return [];
      return [
        {
          _id: String(row._id),
          inApp: !!row.inApp,
          fullName: guest?.fullName || "Invited guest",
          team: guest?.team,
          ...(event.team === actor.team ? { email: row.email } : {}),
          deliveryStatus: row.deliveryStatus,
          lastSentAt: row.lastSentAt,
          resendAvailableAt: row.lastAttemptAt
            ? new Date(row.lastAttemptAt.getTime() + 60000)
            : null,
          sendCount: row.sendCount,
        },
      ];
    });
  }

  async accept(token: string, actor: any) {
    let payload: { invitationId: string; purpose: string };
    try {
      payload = this.jwt.verify(token, {
        secret: this.config.getOrThrow("JWT_ACCESS_SECRET"),
        audience: "event-invitation",
      });
      if (
        payload.purpose !== "event-invitation" ||
        !/^[a-f\d]{24}$/i.test(payload.invitationId)
      )
        throw new Error();
    } catch {
      throw new BadRequestException(
        "This invitation link is invalid or expired. Ask the event team to resend it.",
      );
    }
    const invitation = await this.invitations.findById(payload.invitationId);
    if (!invitation)
      throw new BadRequestException("This invitation no longer exists");
    if (actor.email.toLowerCase() !== invitation.email)
      throw new ForbiddenException(
        "Sign in with the email address that received this invitation",
      );
    return this.acceptInvitation(invitation, actor);
  }

  private async acceptInvitation(invitation: any, actor: any) {
    const eventId = String(invitation.eventId);
    const event = await this.events.get(eventId);
    if (event.endDate <= new Date())
      throw new BadRequestException("This event has ended");
    // Reuse the ordinary participation flow for reminders, calendar jobs and uniqueness.
    if (
      !(await this.participants.exists({
        eventId,
        userId: actor._id,
        active: true,
      }))
    )
      await this.events.join(eventId, actor);
    await this.invitations.updateOne(
      { _id: invitation._id },
      { $set: { acceptedAt: new Date() } },
    );
    return { eventId, message: "You joined the event" };
  }
}
