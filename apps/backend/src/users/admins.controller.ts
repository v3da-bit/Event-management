import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  AdminManagerGuard,
  canManageAdmins,
  JwtGuard,
  validId,
} from "../auth/security";
import { AdminAccessDto, EmailDto } from "../common/dto";

const fields = "fullName email team isAdmin adminGrantedBy";
function account(user: any) {
  return {
    _id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    team: user.team,
    isAdmin: user.isAdmin === true,
    canManageAdmins: canManageAdmins(user),
  };
}

@Controller("users/admins")
@UseGuards(JwtGuard, AdminManagerGuard)
export class AdminsController {
  constructor(@InjectModel("User") private users: Model<any>) {}

  @Get()
  async list() {
    const admins = await this.users
      .find({ isAdmin: true }, fields)
      .sort({ fullName: 1 });
    return admins.map(account);
  }

  @Post("lookup")
  @HttpCode(200)
  async lookup(@Body() dto: EmailDto) {
    const user = await this.users.findOne(
      { email: dto.email.toLowerCase() },
      fields,
    );
    if (!user) throw new NotFoundException("No account found with this email");
    return account(user);
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() dto: AdminAccessDto,
    @Req() req: any,
  ) {
    validId(id);
    if (id.toLowerCase() === req.user.id)
      throw new ForbiddenException("You cannot change your own admin access");

    // Match the expected role in the write so a stale request cannot
    // overwrite a command-line grant or turn a manager into an event admin.
    const updated = await this.users.findOneAndUpdate(
      dto.isAdmin
        ? { _id: id, isAdmin: { $ne: true } }
        : { _id: id, isAdmin: true, adminGrantedBy: { $ne: null } },
      dto.isAdmin
        ? { $set: { isAdmin: true, adminGrantedBy: req.user._id } }
        : { $set: { isAdmin: false }, $unset: { adminGrantedBy: 1 } },
      { new: true, projection: fields },
    );
    if (!updated)
      throw new ConflictException(
        "Access cannot be changed. Refresh the admin list.",
      );
    return account(updated);
  }
}
