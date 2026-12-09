import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type QuoteDb = NodePgDatabase<typeof schema>;

export function createDb(connectionString: string): { db: QuoteDb; pool: Pool } {
  const pool = new Pool({ connectionString, max: 5 });
  return { db: drizzle(pool, { schema }), pool };
}

export { schema };
