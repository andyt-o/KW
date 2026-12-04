// Shared query and permission DTOs for list pagination and map role flags; validated by the global ValidationPipe.
import { Type } from "class-transformer";
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;
}

export class PermissionsDto {
  @IsBoolean() canView = false;
  @IsBoolean() canPropose = false;
  @IsBoolean() canEditPlan = false;
  @IsBoolean() canEditStops = false;
  @IsBoolean() canEditRoutes = false;
  @IsBoolean() canEditMedia = false;
  @IsBoolean() canChat = false;
  @IsBoolean() canAcceptProposals = false;
  @IsBoolean() canModerate = false;
  @IsBoolean() canRemoveMembers = false;
  @IsBoolean() canInvite = false;
  @IsBoolean() canViewAuditLog = false;
}
