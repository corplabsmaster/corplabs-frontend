/**
 * Database chores for the quote calculator.
 *
 *   npm run db:migrate            apply pending migrations (runs before every build)
 *   npm run quote:seed -- a@b.co  create the sample quote for these viewer emails
 *
 * Both do nothing, successfully, when DATABASE_URL is not set, so the
 * marketing site still builds where no database is configured.
 *
 * On a Vercel PREVIEW build, setting QUOTE_SEED_EMAILS (comma-separated) seeds
 * the sample quote once and prints its address in the build log. Production
 * builds never seed.
 */
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { SAMPLE_QUOTE } from "../data/quote/sample";
import { createDb } from "../lib/quote/db/client";
import { quote } from "../lib/quote/db/schema";
import { createQuote } from "../lib/quote/service";

const SEEDED_BY = "seed";

async function seed(db: ReturnType<typeof createDb>["db"], emails: string[]) {
  const [existing] = await db.select().from(quote).where(eq(quote.createdBy, SEEDED_BY)).limit(1);
  const row =
    existing ?? (await createQuote(db, { ...SAMPLE_QUOTE, viewerEmails: emails, createdBy: SEEDED_BY }));
  console.log(
    `[quote] sample quote ${row.publicId} ${existing ? "already exists" : "created"}: /q/${row.token}`
  );
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log(`[quote] DATABASE_URL is not set; skipping ${command}.`);
    return;
  }
  const { db, pool } = createDb(url);
  try {
    if (command === "migrate") {
      await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
      console.log("[quote] migrations applied.");
      const emails = (process.env.QUOTE_SEED_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
      if (emails.length > 0 && process.env.VERCEL_ENV !== "production") await seed(db, emails);
    } else if (command === "seed") {
      if (args.length === 0) throw new Error("Usage: npm run quote:seed -- viewer@example.com [more…]");
      await seed(db, args);
    } else {
      throw new Error(`Unknown command: ${command}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
