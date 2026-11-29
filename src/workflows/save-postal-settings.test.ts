import test from "node:test"
import assert from "node:assert/strict"
import { asValue } from "@medusajs/framework/awilix"
import { createMedusaContainer, MedusaError } from "@medusajs/framework/utils"
import { savePostalSettingsWorkflow } from "./save-postal-settings"

const previous = {
  id: "postal",
  auth_type: "smtp-api",
  from_address: "old@example.com",
  base_url: "https://postal.example.com",
  test_to: "",
  pending_restart: false,
  revision: 3,
}

const makeContainer = () => {
  const updates: Array<Record<string, unknown>> = []
  const service = {
    savePostalSettingsRevision: async (change: Record<string, string>) => ({
      previous,
      current: { ...previous, ...change, pending_restart: true, revision: 4 },
    }),
    updatePostalSettings: async (data: Record<string, unknown>) => {
      updates.push(data)
    },
    deletePostalSettings: async () => {},
  }
  const container = createMedusaContainer()
  container.register({ postalPlugin: asValue(service) })
  return { container, updates }
}

// Registered once for this file: node:test runs each file in its own process.
let rejectSave = false
savePostalSettingsWorkflow.hooks.postalSettingsSaved(async ({ settings }) => {
  if (rejectSave) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Rejected sender ${settings.from}`
    )
  }
})

test("a save returns the public settings and readiness", async () => {
  rejectSave = false
  process.env.POSTAL_API_KEY = "isolated-api-key"
  const { container, updates } = makeContainer()

  const { result } = await savePostalSettingsWorkflow(container).run({
    input: { from: "new@example.com" },
  })

  assert.equal(result.settings.from, "new@example.com")
  assert.equal(result.settings.api_key, "")
  assert.equal(result.ready_for_test, true)
  assert.equal(result.validation_error, null)
  assert.equal(updates.length, 0)
})

test("a failing postalSettingsSaved hook restores the previous settings row", async () => {
  rejectSave = true
  const { container, updates } = makeContainer()

  await assert.rejects(
    savePostalSettingsWorkflow(container).run({
      input: { from: "new@example.com" },
    }),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      error.message === "Rejected sender new@example.com"
  )
  assert.deepEqual(updates, [
    {
      id: "postal",
      auth_type: "smtp-api",
      from_address: "old@example.com",
      base_url: "https://postal.example.com",
      test_to: "",
      pending_restart: false,
      revision: 3,
    },
  ])
})
