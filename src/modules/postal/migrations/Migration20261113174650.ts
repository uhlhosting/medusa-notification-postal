import { Migration } from "@medusajs/framework/mikro-orm/migrations"

const SEEDED_FIELDS = [
  ["from_address", "POSTAL_FROM"],
  ["base_url", "POSTAL_BASE_URL"],
  ["test_to", "POSTAL_TEST_TO"],
] as const

/**
 * Earlier boot loaders seeded the settings row from POSTAL_FROM,
 * POSTAL_BASE_URL and POSTAL_TEST_TO when no row existed. Effective settings
 * are `row || environment`, so those copies froze the environment values and a
 * later change to the variables had no effect. This clears every stored value
 * that still equals its variable at migration time: the effective value is
 * unchanged, and the environment governs it again. Values an operator saved
 * that differ from the environment are kept.
 *
 * Irreversible by design: the cleared copies carry no information.
 */
export class Migration20261113174650 extends Migration {
  override async up(): Promise<void> {
    const knex = this.getKnex()

    for (const [column, variable] of SEEDED_FIELDS) {
      const value = process.env[variable]
      if (!value) {
        continue
      }

      this.addSql(
        knex
          .raw(
            `update "postal_setting" set ?? = '' where "id" = 'postal' and ?? = ? and "deleted_at" is null;`,
            [column, column, value]
          )
          .toQuery()
      )
    }
  }

  override async down(): Promise<void> {
    // Nothing to restore: the environment supplies the cleared values.
  }
}
