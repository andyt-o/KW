// Lists base map styles for GET /v1/map-styles: provider styles normally, and the backend-served offline style when NODE_ENV=test.
import type { AppConfig, MapStyleOption } from "./config";

export const TEST_STYLE_ID = "offline-test";
export const TEST_STYLE_PATH = "/v1/map-styles/test/style.json";

export function listMapStyles(config: AppConfig): MapStyleOption[] {
  if (config.nodeEnv === "test") {
    return [{ id: TEST_STYLE_ID, name: "Offline test", styleUrl: TEST_STYLE_PATH }];
  }
  return config.mapStyles;
}
