import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { verifySecretReport } from "./verify-secret-report.mjs"

const historicalPasswordInUrlFingerprints = [
  "fdaa52d87a359df716605fd46fabb0d89cf11a75:src/providers/postal/services/postal.test.ts:Password in URL:1082",
  "5057f9b8576dee224ff1669bac294e37603a9b75:src/modules/postal/loaders/sync-postal-settings.test.ts:Password in URL:143",
  "5057f9b8576dee224ff1669bac294e37603a9b75:src/modules/postal/loaders/sync-postal-settings.test.ts:Password in URL:191",
  "5057f9b8576dee224ff1669bac294e37603a9b75:src/modules/postal/settings.test.ts:Password in URL:246",
  "5057f9b8576dee224ff1669bac294e37603a9b75:src/workflows/steps/save-postal-settings.test.ts:Password in URL:60",
]

test("keeps new credential URLs detectable and only the historical fixtures ignored", () => {
  assert.equal(existsSync(new URL("../.gitlab/secret-detection-ruleset.toml", import.meta.url)), false)
  assert.match(readFileSync(new URL("../.gitlab-ci.yml", import.meta.url), "utf8"), /template: Jobs\/Secret-Detection\.latest\.gitlab-ci\.yml/)

  const ignoreEntries = readFileSync(new URL("../.gitleaksignore", import.meta.url), "utf8")
    .split(/\r?\n/u)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith("#"))
  assert.deepEqual(ignoreEntries, historicalPasswordInUrlFingerprints)

  const futurePassword = "future-fixture-password"
  const futureCredentialUrl = ["https://future-fixture-user:", futurePassword, "@example.test"].join("")
  const futureFingerprint = `${"1".repeat(40)}:scripts/fixtures/future-password-in-url.txt:Password in URL:1`
  assert.equal(new URL(futureCredentialUrl).password, futurePassword)
  assert.equal(ignoreEntries.includes(futureFingerprint), false)
})

const valid = { version: "15.2.1", scan: { type: "secret_detection", status: "success" }, vulnerabilities: [] }
test("accepts successful empty scanner report", () => assert.equal(verifySecretReport(valid), 0))
for (const invalid of [undefined, {}, { ...valid, vulnerabilities: null }, { ...valid, vulnerabilities: [{}] }, { ...valid, scan: { type: "secret_detection", status: "failure" } }, { ...valid, version: null }]) {
  test("rejects missing, malformed, unsuccessful or nonempty scanner report", () => assert.throws(() => verifySecretReport(invalid)))
}

test("fixed-path CLI fails closed without leaking report content", async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const { fileURLToPath } = await import("node:url")
  const { spawnSync } = await import("node:child_process")
  const directory = mkdtempSync(join(tmpdir(), "postal-secret-gate-"))
  const checker = fileURLToPath(new URL("./verify-secret-report.mjs", import.meta.url))
  const run = () => spawnSync(process.execPath, [checker, "alternate.json"], { cwd: directory, encoding: "utf8" })
  try {
    writeFileSync(join(directory, "alternate.json"), JSON.stringify(valid))
    assert.equal(run().status, 1)
    for (const report of ["not-json-SYNTHETIC_SENTINEL", JSON.stringify({ ...valid, scan: { type: "secret_detection", status: "failure" } }), JSON.stringify({ ...valid, vulnerabilities: [{ raw_source_code_extract: "SYNTHETIC_SENTINEL" }] })]) {
      writeFileSync(join(directory, "gl-secret-detection-report.json"), report)
      const result = run()
      assert.equal(result.status, 1)
      assert.doesNotMatch(result.stdout + result.stderr, /SYNTHETIC_SENTINEL/)
    }
    writeFileSync(join(directory, "gl-secret-detection-report.json"), JSON.stringify(valid))
    assert.equal(run().status, 0)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})
