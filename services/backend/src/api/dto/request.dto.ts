// Request DTOs for proposals, tiebreaks, ownership offers, and access requests, validated by the global ValidationPipe.
import { ArrayMaxSize, IsBase64, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { TIEBREAK_METHODS } from "../../services/tiebreak.service";
import { PageQueryDto } from "./common.dto";

export const PROPOSAL_STATUSES = ["pending", "accepted", "declined", "withdrawn", "expired"] as const;
export const ACCESS_REQUEST_STATUSES = ["pending", "approved", "declined", "withdrawn", "expired"] as const;

export class ProposalQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(PROPOSAL_STATUSES) status?: (typeof PROPOSAL_STATUSES)[number];
}

export class AccessRequestQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(ACCESS_REQUEST_STATUSES) status?: (typeof ACCESS_REQUEST_STATUSES)[number];
}

export class CreateProposalDto {
  @IsBase64() updateBase64 = "";
  @IsOptional() @IsString() @MaxLength(128) targetElementId?: string | null;
}

export class CreateTiebreakDto {
  @IsIn(TIEBREAK_METHODS) method: (typeof TIEBREAK_METHODS)[number] = "coin";
  @IsOptional() @ArrayMaxSize(1000) @IsUUID("all", { each: true }) optionIds?: string[];
}

export class CreateOwnershipOfferDto {
  @IsUUID("all") recipientUserId = "";
}

export class DeclineOwnershipOfferDto {
  @IsOptional() @IsBoolean() deleteMap?: boolean;
}

export class CreateAccessRequestDto {
  @IsUUID("all") requestedRoleId = "";
}
