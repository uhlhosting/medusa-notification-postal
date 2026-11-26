import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { knex } from "@medusajs/framework/mikro-orm/knex"
import { Migration20261102112047 } from "./migrations/Migration20261102112047"
import { Migration20261113174650 } from "./migrations/Migration20261113174650"

const upSql = async () => {
  const sql: string[] = []
  const migration = Object.create(Migration20261102112047.prototype) as Migration20261102112047
  ;(migration as unknown as { addSql: (statement: string) => void }).addSql = (statement) => {
    sql.push(statement)
  }
  await migration.up()
  return sql
}

test("marks historical callbacks published only while replay_key is absent", async () => {
  const sql = await upSql()
  assert.equal(sql.length, 5)
  assert.match(sql[0], /attname = 'replay_key'/)
  assert.match(sql[0], /set published_at = created_at/)
  for (const statement of sql.slice(1)) {
    assert.match(statement, /if (not )?exists/)
    assert.doesNotMatch(statement, /\bupdate\b|\bdelete\b/i)
  }
})

test("never ships the migration name another first-party plugin already recorded", () => {
  const names = readdirSync(join(__dirname, "migrations"))
    .filter((file) => /^Migration\d+\.ts$/.test(file))
    .map((file) => file.replace(/\.ts$/, ""))
  // Recorded by @uhlhosting/medusa-plugin-marketing-mautic 2.0.0 in the shared
  // mikro_orm_migrations table; reusing it silently skips one of the two.
  assert.ok(!names.includes("Migration20261011120000"))
})

test("the seed repair clears only stored values that still equal their variable", async () => {
  const sql: string[] = []
  const migration = Object.create(
    Migration20261113174650.prototype
  ) as Migration20261113174650
  Object.assign(migration, {
    getKnex: () => knex({ client: "pg" }),
    addSql: (statement: string) => void sql.push(statement),
  })

  const previous = {
    POSTAL_FROM: process.env.POSTAL_FROM,
    POSTAL_BASE_URL: process.env.POSTAL_BASE_URL,
    POSTAL_TEST_TO: process.env.POSTAL_TEST_TO,
  }
  process.env.POSTAL_FROM = "it's@example.test"
  delete process.env.POSTAL_BASE_URL
  process.env.POSTAL_TEST_TO = ""
  try {
    await migration.up()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }

  assert.deepEqual(sql, [
    `update "postal_setting" set "from_address" = '' where "id" = 'postal' and "from_address" = 'it''s@example.test' and "deleted_at" is null;`,
  ])
})
