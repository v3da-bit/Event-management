import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { JwtGuard } from "../auth/security";
import { AcceptInvitationDto, InviteDto } from "../common/dto";
import { InvitationsService } from "./invitations.service";

@Controller()
@UseGuards(JwtGuard)
export class InvitationsController {
  constructor(private invitations: InvitationsService) {}

  @Get("events/:id/invitations")
  list(@Param("id") id: string, @Req() req: any) {
    return this.invitations.list(id, req.user);
  }

  @Get("invitations")
  inbox(@Req() req: any) {
    return this.invitations.inbox(req.user);
  }

  @Post("events/:id/invitations/in-app")
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  inviteInApp(
    @Param("id") id: string,
    @Body() dto: InviteDto,
    @Req() req: any,
  ) {
    return this.invitations.inviteInApp(id, dto.email, req.user);
  }

  @Post("invitations/:id/accept")
  acceptInApp(@Param("id") id: string, @Req() req: any) {
    return this.invitations.acceptInApp(id, req.user);
  }

  @Post("events/:id/invitations")
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  invite(@Param("id") id: string, @Body() dto: InviteDto, @Req() req: any) {
    return this.invitations.invite(id, dto.email, req.user);
  }

  @Post("invitations/accept")
  accept(@Body() dto: AcceptInvitationDto, @Req() req: any) {
    return this.invitations.accept(dto.token, req.user);
  }
}
