// Path DTO for the checkout session outcome route, validated by the global ValidationPipe against the contract's CheckoutSessionId pattern.
import { Matches, MaxLength } from "class-validator";

export class CheckoutSessionParamsDto {
  @MaxLength(255)
  @Matches(/^cs_(test|live)_[A-Za-z0-9]+$/)
  sessionId = "";
}
