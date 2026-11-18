import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Match Next's development environment precedence. Never override runtime variables.
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Generation/builds need no live database; migration commands use the real runtime URL.
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://build:build@localhost:5432/build" },
});
