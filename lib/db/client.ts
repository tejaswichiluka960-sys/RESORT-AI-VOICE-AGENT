import { Pool, type PoolClient, type PoolConfig } from "pg";
import type { DbPool, DbQueryResult } from "../tools/shared";

const DB_CONNECT_RETRIES = 3;
const DB_RETRY_DELAYS_MS = [250, 750, 1500];

function isTransientConnectionError(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code)
    : "";

  return ["EAI_AGAIN", "ECONNRESET", "ETIMEDOUT", "ENETUNREACH", "EHOSTUNREACH"].includes(code);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

class ResilientPool implements DbPool {
  constructor(private readonly pool: Pool) {}

  async connect(): Promise<PoolClient> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= DB_CONNECT_RETRIES; attempt += 1) {
      try {
        return await this.pool.connect();
      } catch (error) {
        lastError = error;
        if (!isTransientConnectionError(error) || attempt === DB_CONNECT_RETRIES) {
          throw error;
        }
        await wait(DB_RETRY_DELAYS_MS[attempt] ?? DB_RETRY_DELAYS_MS.at(-1)!);
      }
    }

    throw lastError;
  }

  async query<T>(
    text: string,
    values?: unknown[],
  ): Promise<DbQueryResult<T>> {
    const client = await this.connect();
    try {
      return (await client.query(text, values)) as unknown as DbQueryResult<T>;
    } finally {
      client.release();
    }
  }

  async end(): Promise<void> {
    await this.pool.end();
  }
}

let pool: ResilientPool | undefined;

function getPoolConfig(): PoolConfig {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and provide a PostgreSQL connection string.",
    );
  }

  return {
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: false }
        : undefined,
  };
}

export function getDbPool(): DbPool & { end(): Promise<void> } {
  if (!pool) {
    pool = new ResilientPool(new Pool(getPoolConfig()));
  }

  return pool;
}

export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
