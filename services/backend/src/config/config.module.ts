// Global module that exposes the parsed settings object under the APP_CONFIG token.
import { Global, Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { AppConfig, parseConfig } from "./config";

export const APP_CONFIG = "APP_CONFIG";

@Global()
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [
    {
      provide: APP_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): AppConfig => parseConfig((key) => config.get<string>(key)),
    },
  ],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
