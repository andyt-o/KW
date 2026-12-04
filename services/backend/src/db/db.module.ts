// Global module that opens the database chosen by DATABASE_URL (PostgreSQL) or SQLITE_PATH (development).
import { Global, Module } from "@nestjs/common";
import { AppConfig } from "../config/config";
import { APP_CONFIG, AppConfigModule } from "../config/config.module";
import { DATABASE, Database } from "./database";
import { PostgresDatabase } from "./postgres.database";
import { SqliteDatabase } from "./sqlite.database";

@Global()
@Module({
  imports: [AppConfigModule],
  providers: [
    {
      provide: DATABASE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): Database =>
        config.databaseUrl ? PostgresDatabase.create(config.databaseUrl) : SqliteDatabase.open(config.sqlitePath),
    },
  ],
  exports: [DATABASE],
})
export class DbModule {}
