// Request and query DTOs for stops, places, geocoding, route options, polls, chat, comments, and access offers.
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { PageQueryDto } from "./common.dto";

export const ROUTE_MODES = ["walk", "vehicle", "bus", "train", "plane"] as const;

export class StopBodyDto {
  @IsOptional() @IsUUID("all") placeId?: string | null;
  @IsOptional() @IsString() @MaxLength(200) label?: string | null;
  @IsOptional() @IsDateString() scheduledAt?: string | null;
  @IsOptional() @IsString() @MaxLength(64) timezone?: string | null;
  @IsOptional() @IsString() @MaxLength(120) section?: string | null;
}

export class GeocodeQueryDto {
  @IsString() @MinLength(2) @MaxLength(200) q = "";
  @IsOptional() @IsString() @MaxLength(16) lang?: string;
  @IsOptional() @Type(() => Number) @IsLatitude() biasLat?: number;
  @IsOptional() @Type(() => Number) @IsLongitude() biasLng?: number;
}

export class CreatePlaceDto {
  @IsString() @MinLength(1) candidateToken = "";
}

export class RouteOptionsDto {
  @IsUUID("all") fromStopId = "";
  @IsUUID("all") toStopId = "";
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(ROUTE_MODES, { each: true })
  modes: (typeof ROUTE_MODES)[number][] = [];
}

export class RouteOptionPatchDto {
  @IsBoolean() isPreferred = false;
}

export class PollOptionDto {
  @IsString() @MinLength(1) @MaxLength(200) label = "";
  @IsBoolean() allowGuests = false;
  @IsUUID("all", { each: true }) roleIds: string[] = [];
}

export class PlacePromotionsQueryDto extends PageQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === "true" ? true : value === "false" ? false : value))
  @IsBoolean()
  activeOnly: boolean = true;
}

export class CreatePollDto {
  @IsString() @MinLength(1) @MaxLength(300) question = "";
  @IsOptional() @IsDateString() closesAt?: string | null;
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PollOptionDto)
  options: PollOptionDto[] = [];
}

export class VoteDto {
  @IsUUID("all") optionId = "";
}

export class MessageBodyDto {
  @IsString() @MinLength(1) @MaxLength(2000) body = "";
}

export class ChatQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 50;
  @IsOptional() @IsString() @MaxLength(512) after?: string;
  @IsOptional() @IsString() @MaxLength(512) before?: string;
}

export class OwnershipOfferDto {
  @IsUUID("all") recipientUserId = "";
}

export class DeclineOfferDto {
  @IsOptional() @IsBoolean() deleteMap?: boolean;
}

export class AccessRequestDto {
  @IsUUID("all") requestedRoleId = "";
}

export class DiscoverQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 50;
  @IsOptional() @IsString() @MaxLength(512) cursor?: string;
}
