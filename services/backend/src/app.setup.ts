// Shared HTTP setup (route prefix, security headers, CORS) applied to the app in main.ts and in tests.
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import helmet from "@fastify/helmet";
import type { AppConfig } from "./config/config";
import { UPLOAD_BODY_LIMIT } from "./uploads/upload-settings";

export const API_PREFIX = "v1";

const ALLOWED_METHODS = "GET,POST,PUT,PATCH,DELETE,OPTIONS";
const ALLOWED_HEADERS = "Content-Type,X-WayTogether-Client";

export async function configureApp(app: NestFastifyApplication, config: AppConfig): Promise<void> {
  app.setGlobalPrefix(API_PREFIX);
  await app.register(helmet);
  app.getHttpAdapter().getInstance().addContentTypeParser(
    "multipart/form-data",
    { parseAs: "buffer", bodyLimit: UPLOAD_BODY_LIMIT },
    (_request, body, done) => {
      done(null, body);
    },
  );
  app.getHttpAdapter().getInstance().addHook("onRequest", async (request, reply) => {
    void reply.header("Vary", "Origin");
    void reply.header("Access-Control-Allow-Origin", config.webOrigin);
    void reply.header("Access-Control-Allow-Credentials", "true");
    void reply.header("Access-Control-Allow-Methods", ALLOWED_METHODS);
    void reply.header("Access-Control-Allow-Headers", ALLOWED_HEADERS);
    if (request.method === "OPTIONS") {
      await reply.status(204).send();
    }
  });
}
