import { spawnSync } from "node:child_process"
import { readdirSync } from "node:fs"
import path from "node:path"

/*
 * Runs every HTTP integration spec in its own Jest process.
 *
 * Each spec boots a complete Medusa application with
 * `medusaIntegrationTestRunner`. Medusa's module loaders keep process-wide
 * registries, so a second application booted in the same Jest process
 * (`--runInBand`) fails before any test runs ("Loaders for module ... failed:
 * Method Map.prototype.set called on incompatible receiver"). One process per
 * spec gives each application its own loader registry and database lifecycle.
 */
const directory = "integration-tests/http"
const specs = readdirSync(directory)
  .filter((file) => /\.spec\.[jt]s$/.test(file))
  .sort()

if (specs.length === 0) {
  console.error(`No HTTP integration specs found in ${directory}`)
  process.exit(1)
}

for (const spec of specs) {
  console.log(`\n▶ ${spec}`)
  // `pnpm exec` (not a bare `node jest.js`) so Jest gets pnpm's NODE_PATH:
  // Medusa resolves default plugins such as @medusajs/draft-order, which
  // pnpm does not hoist, through it.
  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "jest",
      "--runInBand",
      "--runTestsByPath",
      path.join(directory, spec),
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, "--experimental-vm-modules"]
          .filter(Boolean)
          .join(" "),
        TEST_TYPE: "integration:http",
      },
    }
  )

  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}
