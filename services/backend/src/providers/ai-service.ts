// HTTP client for the internal AI service; the only code that calls services/ai, used by the assist services.
import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import type {
  AiDiscoverAssistRequest,
  AiDiscoverAssistResponse,
  AiFailure,
  AiMapAssistRequest,
  AiMapAssistResponse,
} from "./ai-service.contract";
import { AiServiceError, parseDiscoverAssistResponse, parseMapAssistResponse } from "./ai-service.contract";

export const AI_SERVICE = "AI_SERVICE";

export interface AiService {
  readonly configured: boolean;
  runMapAssist(requestId: string, body: AiMapAssistRequest): Promise<AiMapAssistResponse>;
  runDiscoverAssist(requestId: string, body: AiDiscoverAssistRequest): Promise<AiDiscoverAssistResponse>;
}

const SERVICE_ERROR_CODES = new Map<string, AiFailure>([
  ["UNAUTHORIZED", "unauthorized"],
  ["VALIDATION_FAILED", "validation"],
  ["BYOK_KEY_REJECTED", "byok_rejected"],
  ["BUDGET_EXCEEDED", "budget_exceeded"],
  ["MODEL_UNAVAILABLE", "model_unavailable"],
  ["PROVIDER_UNAVAILABLE", "provider_unavailable"],
]);

@Injectable()
export class AiServiceClient implements AiService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.aiServiceSecret !== null;
  }

  runMapAssist(requestId: string, body: AiMapAssistRequest): Promise<AiMapAssistResponse> {
    return this.post("/v1/map-assists", requestId, body, (raw) => parseMapAssistResponse(raw, requestId));
  }

  runDiscoverAssist(requestId: string, body: AiDiscoverAssistRequest): Promise<AiDiscoverAssistResponse> {
    return this.post("/v1/discover-assists", requestId, body, (raw) => parseDiscoverAssistResponse(raw, requestId));
  }

  private async post<T>(path: string, requestId: string, body: unknown, parse: (raw: unknown) => T): Promise<T> {
    const secret = this.config.aiServiceSecret;
    if (secret === null) {
      throw new AiServiceError("unauthorized");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => { controller.abort(); }, this.config.aiServiceTimeoutMs);
    let status: number;
    let text: string;
    try {
      const res = await fetch(`${this.config.aiServiceUrl.replace(/\/+$/, "")}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-service-token": secret,
          "x-request-id": requestId,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      status = res.status;
      text = await res.text();
    } catch {
      throw new AiServiceError("provider_unavailable");
    } finally {
      clearTimeout(timer);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text) as unknown;
    } catch {
      throw new AiServiceError(status >= 500 ? "provider_unavailable" : "bad_response");
    }
    if (status < 200 || status >= 300) {
      throw new AiServiceError(failureFor(status, raw));
    }
    return parse(raw);
  }
}

function failureFor(status: number, raw: unknown): AiFailure {
  const code = errorCodeOf(raw);
  const mapped = code === null ? undefined : SERVICE_ERROR_CODES.get(code);
  if (mapped !== undefined) {
    return mapped;
  }
  return status >= 500 ? "provider_unavailable" : "bad_response";
}

function errorCodeOf(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null || !("error" in raw)) {
    return null;
  }
  const error: unknown = raw.error;
  if (typeof error !== "object" || error === null || !("code" in error) || typeof error.code !== "string") {
    return null;
  }
  return error.code;
}
