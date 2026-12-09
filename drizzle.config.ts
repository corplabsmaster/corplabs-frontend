import { defineConfig } from "drizzle-kit";

/** `npm run db:generate` writes SQL to drizzle/ after a schema change. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/quote/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
