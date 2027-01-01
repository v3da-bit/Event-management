import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { AdminsController } from "./admins.controller";
@Module({ controllers: [UsersController, AdminsController] })
export class UsersModule {}
