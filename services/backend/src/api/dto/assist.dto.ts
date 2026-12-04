// Request DTOs for the AI assist routes: map intents and discover interests, validated at the HTTP boundary.
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class AssistNearDto {
  @IsNumber() @IsLatitude() latitude = 0;
  @IsNumber() @IsLongitude() longitude = 0;
}

export class AssistDatesDto {
  @Matches(CALENDAR_DATE) start = "";
  @Matches(CALENDAR_DATE) end = "";
}

export class AssistIntentDto {
  @IsIn(["suggest_places", "find_promotions", "find_transport"]) kind = "";
  @IsOptional() @IsString() @MaxLength(60) category?: string | null;
  @IsOptional() @IsString() @MaxLength(120) city?: string | null;
  @IsOptional() @IsString() @MaxLength(120) country?: string | null;
  @IsOptional() @ValidateNested() @Type(() => AssistNearDto) near?: AssistNearDto;
  @IsOptional() @ValidateNested() @Type(() => AssistDatesDto) dates?: AssistDatesDto;
  @IsOptional() @IsString() @MaxLength(500) note?: string | null;
}

export class MapAssistRequestDto {
  @ValidateNested() @Type(() => AssistIntentDto) intent: AssistIntentDto = new AssistIntentDto();
}

export class DiscoverInterestsDto {
  @IsOptional() @IsString() @MaxLength(120) destination?: string | null;
  @IsOptional() @IsString() @Matches(/^[A-Za-z]{2}$/) countryCode?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(60, { each: true }) themes?: string[];
  @IsOptional() @IsString() @MaxLength(500) note?: string | null;
}

export class DiscoverAssistRequestDto {
  @ValidateNested() @Type(() => DiscoverInterestsDto) interests: DiscoverInterestsDto = new DiscoverInterestsDto();
}
