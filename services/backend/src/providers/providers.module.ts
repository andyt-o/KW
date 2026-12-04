// Module that binds the geocoder and router ports to offline fixtures in NODE_ENV=test, and to Nominatim and OSRM otherwise; also binds the internal AI service client.
import { Global, Module } from "@nestjs/common";
import { AppConfig } from "../config/config";
import { APP_CONFIG, AppConfigModule } from "../config/config.module";
import type { Geocoder, Router } from "./base";
import { GEOCODER, ROUTER } from "./base";
import { AI_SERVICE, AiServiceClient } from "./ai-service";
import { FixtureGeocoder, FixtureRouter } from "./fixtures";
import { NominatimGeocoder } from "./nominatim";
import { OsrmRouter } from "./osrm";

function geocoderFor(config: AppConfig): Geocoder {
  return config.nodeEnv === "test" ? new FixtureGeocoder() : new NominatimGeocoder(config.geocoderBaseUrl, config.nominatimUserAgent);
}

function routerFor(config: AppConfig): Router {
  return config.nodeEnv === "test" ? new FixtureRouter() : new OsrmRouter(config.routerBaseUrl);
}

@Global()
@Module({
  imports: [AppConfigModule],
  providers: [
    { provide: GEOCODER, inject: [APP_CONFIG], useFactory: (config: AppConfig) => geocoderFor(config) },
    { provide: ROUTER, inject: [APP_CONFIG], useFactory: (config: AppConfig) => routerFor(config) },
    { provide: AI_SERVICE, inject: [APP_CONFIG], useFactory: (config: AppConfig) => new AiServiceClient(config) },
  ],
  exports: [GEOCODER, ROUTER, AI_SERVICE],
})
export class ProvidersModule {}
