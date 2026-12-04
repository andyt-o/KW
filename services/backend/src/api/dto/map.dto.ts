// Request DTOs for maps, roles, members, invitations, join requests, and guest sessions.
import { Type } from "class-transformer";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { PageQueryDto, PermissionsDto } from "./common.dto";

export const MAP_LIST_VIEWS = ["all", "recent"] as const;

export class MapListQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(MAP_LIST_VIEWS) view: (typeof MAP_LIST_VIEWS)[number] = "all";
}

export class CreateMapDto {
  @IsString() @MinLength(1) @MaxLength(120) name = "";
  @IsOptional() @IsIn(["private", "public"]) visibility?: "private" | "public";
  @IsOptional() @IsIn(["notebook", "professional"]) defaultTheme?: "notebook" | "professional";
}

export class UpdateMapDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @IsIn(["private", "public"]) visibility?: "private" | "public";
  @IsOptional() @IsIn(["notebook", "professional"]) defaultTheme?: "notebook" | "professional";
  @IsOptional() @IsInt() @Min(1) @Max(3650) chatWindowDays?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(100000) chatMessageCount?: number | null;
}

export class MapRoleDto {
  @IsString() @MinLength(1) @MaxLength(60) name = "";
  @ValidateNested() @Type(() => PermissionsDto) permissions: PermissionsDto = new PermissionsDto();
}

export class MapRoleUpdateDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(60) name?: string;
  @IsOptional() @ValidateNested() @Type(() => PermissionsDto) permissions?: PermissionsDto;
}

export class ChangeMemberRoleDto {
  @IsUUID("all") roleId = "";
}

export class SetGuestPasswordDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(16) password?: string | null;
}

export class GuestSessionDto {
  @Matches(/^Guest [1-9][0-9]*$/) guestName = "";
  @IsString() @MinLength(1) @MaxLength(16) password = "";
}

export class CreateInvitationDto {
  @IsIn(["single_use", "open", "view_only"]) kind: "single_use" | "open" | "view_only" = "open";
  @IsOptional() @IsUUID("all") roleId?: string;
  @IsDateString() expiresAt = "";
}
