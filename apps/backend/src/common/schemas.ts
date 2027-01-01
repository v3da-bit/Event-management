import { Schema, Types } from "mongoose";
const ref = (name: string) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required: true,
});
const LocationPinSchema = new Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false },
);
export const UserSchema = new Schema(
  {
    fullName: { type: String, required: true },
    email: { type: String, unique: true, required: true },
    isAdmin: { type: Boolean, default: false },
    adminGrantedBy: { type: Schema.Types.ObjectId, ref: "User" },
    passwordHash: { type: String, required: true, select: false },
    team: {
      type: String,
      enum: ["GROOM", "BRIDE"],
      required: true,
      immutable: true,
    },
    profileImage: String,
    googleCalendarConnected: { type: Boolean, default: false },
    googleCalendarDisconnectRequested: { type: Boolean, default: false },
    googleRefreshTokenEncrypted: { type: String, select: false },
    googleAccountId: String,
  },
  { timestamps: true },
);
export const EventSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    team: {
      type: String,
      enum: ["GROOM", "BRIDE"],
      required: true,
      immutable: true,
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    timezone: { type: String, default: "Asia/Kolkata" },
    location: String,
    locationPin: { type: LocationPinSchema, default: null },
    reminderMinutes: {
      type: Number,
      default: 1440,
      enum: [0, 15, 60, 1440, 10080],
    },
    coverImage: String,
    createdBy: ref("User"),
    deletedAt: Date,
  },
  { timestamps: true },
);
EventSchema.index({ team: 1, startDate: 1 });
export const WishlistSchema = new Schema(
  {
    eventId: ref("Event"),
    title: { type: String, required: true },
    description: { type: String, default: "" },
    image: String,
    location: String,
    locationPin: { type: LocationPinSchema, default: null },
    isCompleted: { type: Boolean, default: false },
    completedBy: { type: Schema.Types.ObjectId, ref: "User" },
    completedAt: Date,
    createdBy: ref("User"),
  },
  { timestamps: true },
);
WishlistSchema.index({ eventId: 1 });
export const ParticipantSchema = new Schema(
  {
    eventId: ref("Event"),
    userId: ref("User"),
    joinedAt: { type: Date, default: Date.now },
    active: { type: Boolean, default: true },
    googleCalendarEventId: String,
    calendarGeneration: { type: Number, default: 0 },
    googleCalendarId: { type: String, default: "primary" },
    syncStatus: {
      type: String,
      enum: ["PENDING", "SYNCED", "FAILED"],
      default: "PENDING",
    },
    lastSyncedAt: Date,
  },
  { timestamps: true },
);
ParticipantSchema.index({ userId: 1, eventId: 1 }, { unique: true });
export const SessionSchema = new Schema(
  {
    userId: ref("User"),
    sid: { type: String, required: true, unique: true, sparse: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
export const InvitationSchema = new Schema(
  {
    eventId: ref("Event"),
    email: { type: String, required: true },
    invitedBy: ref("User"),
    inApp: { type: Boolean, default: false },
    deliveryStatus: {
      type: String,
      enum: ["SENDING", "SENT", "FAILED"],
      default: "FAILED",
    },
    lastAttemptAt: Date,
    lastSentAt: Date,
    sendCount: { type: Number, default: 0 },
    acceptedAt: Date,
  },
  { timestamps: true },
);
InvitationSchema.index({ eventId: 1, email: 1 }, { unique: true });
InvitationSchema.index({ email: 1, inApp: 1, acceptedAt: 1 });
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const JobSchema = new Schema(
  {
    participantId: { ...ref("Participant"), unique: true },
    revision: { type: Number, default: 1 },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: { type: Date, default: () => new Date(0) },
    lastError: String,
  },
  { timestamps: true },
);
JobSchema.index({ nextAttemptAt: 1, lockedUntil: 1 });
export const models = [
  { name: "User", schema: UserSchema },
  { name: "Event", schema: EventSchema },
  { name: "Wishlist", schema: WishlistSchema },
  { name: "Participant", schema: ParticipantSchema },
  { name: "Session", schema: SessionSchema },
  { name: "SyncJob", schema: JobSchema },
  { name: "Invitation", schema: InvitationSchema },
];
export function objectId(value: string) {
  return new Types.ObjectId(value);
}
