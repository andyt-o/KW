// Request DTOs for accounts, sessions, profile, username, deletion, and terms acceptance.
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/;

export class SignUpDto {
  @IsEmail() @MaxLength(254) email = "";
  @IsString() @MinLength(8) @MaxLength(256) password = "";
  @Matches(USERNAME_PATTERN) username = "";
  @IsOptional() @IsString() @MaxLength(60) displayName?: string | null;
  @IsString() @MinLength(1) @MaxLength(32) acceptedTermsVersion = "";
}

export class GuestConversionDto {
  @IsEmail() @MaxLength(254) email = "";
  @IsString() @MinLength(8) @MaxLength(256) password = "";
  @Matches(USERNAME_PATTERN) username = "";
}

export class SignInDto {
  @IsEmail() @MaxLength(254) email = "";
  @IsString() @MinLength(1) @MaxLength(256) password = "";
}

export class UpdateMeDto {
  @IsOptional() @IsString() @MaxLength(60) displayName?: string | null;
  @IsOptional() @IsString() @MaxLength(64) profileIcon?: string | null;
  @IsOptional() @IsIn(["public", "private"]) profileVisibility?: "public" | "private";
}

export class UpdateUsernameDto {
  @Matches(USERNAME_PATTERN) username = "";
}

export class AcceptTermsDto {
  @IsString() @MinLength(1) @MaxLength(32) version = "";
}

export class DeleteMeQuery {
  @IsOptional() @IsIn(["keep", "anonymise"]) deletionMode?: "keep" | "anonymise";
}
