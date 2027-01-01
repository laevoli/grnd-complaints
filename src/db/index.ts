import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

type HyperdriveBinding = { connectionString: string };
type CloudflareBindings = { HYPERDRIVE?: HyperdriveBinding };
type Database = ReturnType<typeof createDatabase>;
type DatabaseResources = {
  connectionString: string;
  pool: Pool;
  db: Database;
};

const csvFixtureMode = process.env.NODE_ENV === "development" && Boolean(process.env.ADMINTRACK_CSV_FIXTURE_PATH);

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlResources?: DatabaseResources;
};

function createDatabase(pool: Pool) {
  return drizzle(pool);
}

function resolveConnectionString(): string | undefined {
  try {
    const cloudflareBindings = getCloudflareContext().env as unknown as CloudflareBindings;
    const hyperdriveUrl = cloudflareBindings.HYPERDRIVE?.connectionString;
    if (hyperdriveUrl) return hyperdriveUrl;
  } catch {
    // In local Next.js development there is no Cloudflare request context.
  }

  return process.env.DATABASE_URL;
}

function getDatabaseResources(): DatabaseResources {
  const connectionString = resolveConnectionString();
  if (!connectionString) {
    const expected = csvFixtureMode
      ? "No database connection is available while the CSV fixture is active."
      : "DATABASE_URL or the Cloudflare HYPERDRIVE binding is required.";
    throw new Error(expected);
  }

  const existing = globalForDb.__arenaNextJsPostgresqlResources;
  if (existing?.connectionString === connectionString) return existing;

  const pool = new Pool({
    connectionString,
    // Keep production Worker isolates from multiplying database connections; Hyperdrive pools upstream.
    ...(process.env.NODE_ENV === "production" ? { max: 1 } : {}),
  });
  const resources = {
    connectionString,
    pool,
    db: createDatabase(pool),
  };

  globalForDb.__arenaNextJsPostgresqlResources = resources;
  return resources;
}

function lazyProxy<T extends object>(getTarget: () => T): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const target = getTarget();
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

// Resolve bindings lazily inside a request. Cloudflare Worker bindings are not available at module load.
export const pool = lazyProxy(() => getDatabaseResources().pool);
export const db = lazyProxy(() => getDatabaseResources().db);
