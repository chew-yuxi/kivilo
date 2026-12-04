import 'dotenv/config'
import { createHash, randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool } from 'pg'

/// Strips Supabase-specific `anon` / `authenticated` role grants and zero-policy RLS
/// toggles so historical Prisma migrations replay cleanly on PlanetScale Postgres
/// (or any standard PostgreSQL instance) while preserving `FROM PUBLIC` restrictions.
export function stripSupabaseSqlForStandardPostgres(sql: string): string {
  return sql
    // Remove bare ALTER DEFAULT PRIVILEGES statements targeting anon/authenticated.
    .replace(
      /ALTER\s+DEFAULT\s+PRIVILEGES[\s\S]*?FROM\s+anon\s*,\s*authenticated\s*,\s*PUBLIC\s*;/gi,
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC;',
    )
    // Remove bare ENABLE ROW LEVEL SECURITY lines (not inside DO $$ blocks).
    .replace(
      /^(?!\s*PERFORM|\s*IF|\s*ELSE|\s*ALTER\s+TABLE\s+"(?:Auth|StagingCreditLedger))[\t ]*ALTER\s+TABLE\s+(?:public\.)?"[^"]+"\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\s*;\s*$/gim,
      '',
    )
    // Collapse `REVOKE ALL [PRIVILEGES] ON [TABLE] <targets> FROM anon, authenticated, PUBLIC;`
    .replace(
      /(REVOKE\s+ALL(?:\s+PRIVILEGES)?\s+ON\s+(?:TABLE\s+)?[\s\S]*?\bFROM\s+)anon\s*,\s*authenticated\s*,\s*PUBLIC\s*;/gi,
      '$1PUBLIC;',
    )
}

export async function bootstrapFreshPostgres() {
  const connectionString = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim()
  if (!connectionString) {
    throw new Error('Set DIRECT_URL or DATABASE_URL before running db:bootstrap:planetscale')
  }

  const pool = new Pool({ connectionString })
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id" VARCHAR(36) NOT NULL,
        "checksum" VARCHAR(64) NOT NULL,
        "finished_at" TIMESTAMPTZ,
        "migration_name" VARCHAR(255) NOT NULL,
        "logs" TEXT,
        "rolled_back_at" TIMESTAMPTZ,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0,
        CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
      );
    `)

    const existing = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS "count" FROM "_prisma_migrations"',
    )
    if ((existing.rows[0]?.count ?? 0) > 0) {
      throw new Error(
        'Refusing to bootstrap: "_prisma_migrations" already has rows. Use `pnpm exec prisma migrate deploy` instead.',
      )
    }

    const migrationsDir = join(process.cwd(), 'prisma/migrations')
    const dirs = readdirSync(migrationsDir)
      .filter((entry) => statSync(join(migrationsDir, entry)).isDirectory())
      .sort()

    for (const name of dirs) {
      const filePath = join(migrationsDir, name, 'migration.sql')
      const rawSql = readFileSync(filePath, 'utf8')
      const checksum = createHash('sha256').update(rawSql).digest('hex')
      const portableSql = stripSupabaseSqlForStandardPostgres(rawSql)

      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        if (portableSql.trim()) {
          await client.query(portableSql)
        }
        await client.query(
          `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
           VALUES ($1, $2, now(), $3, 1)`,
          [randomUUID(), checksum, name],
        )
        await client.query('COMMIT')
        console.log(`Applied ${name}`)
      } catch (error) {
        await client.query('ROLLBACK')
        throw new Error(
          `Migration ${name} failed during PlanetScale bootstrap: ${error instanceof Error ? error.message : String(error)}`,
        )
      } finally {
        client.release()
      }
    }
    console.log(`Bootstrapped ${dirs.length} migrations. Subsequent deploys can run "prisma migrate deploy".`)
  } finally {
    await pool.end()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  bootstrapFreshPostgres().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
