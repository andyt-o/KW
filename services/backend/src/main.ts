// Fastify-backed NestJS entry point for @waytogether/backend; listens on PORT and applies configureApp.
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";
import type { AppConfig } from "./config/config";
import { parseConfig } from "./config/config";
import { CollabServer } from "./collab/collab.server";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), { bufferLogs: true, rawBody: true });
  const config: AppConfig = parseConfig((key) => process.env[key]);
  await configureApp(app, config);
  await app.listen(config.port, "0.0.0.0");
  app.get(CollabServer).attach(app.getHttpServer());
}

void bootstrap();
