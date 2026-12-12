import { Module } from "@nestjs/common";
import { EventsService } from "./events.service";
import { EventsController } from "./events.controller";
import { GoogleCalendarModule } from "../google-calendar/calendar.module";
import { InvitationsController } from "./invitations.controller";
import { InvitationsService } from "./invitations.service";
import { InvitationMailer } from "./invitation-mailer";
@Module({
  imports: [GoogleCalendarModule],
  controllers: [EventsController, InvitationsController],
  providers: [EventsService, InvitationsService, InvitationMailer],
  exports: [EventsService],
})
export class EventsModule {}
