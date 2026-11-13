import test from "node:test"
import assert from "node:assert/strict"
import { POSTAL_SETTINGS_ID } from "../../modules/postal/constants"
import type { PostalSettingRow } from "../../modules/postal/settings"
import { restorePostalSettings } from "./save-postal-settings"

const existing = {
  id: POSTAL_SETTINGS_ID,
  auth_type: "smtp-api",
  from_address: "original@example.com",
  base_url: "https://postal.example.com",
  test_to: "test@example.com",
  pending_restart: false,
  revision: 4,
  created_at: new Date("2026-11-01T00:00:00.000Z"),
  updated_at: new Date("2026-11-02T00:00:00.000Z"),
  deleted_at: null,
} as PostalSettingRow

const createService = () => {
  const updates: Array<Record<string, unknown>> = []
  const deletes: Array<string | string[]> = []
  const service = {
    updatePostalSettings: async (data: Record<string, unknown>) => {
      updates.push(data)
    },
    deletePostalSettings: async (ids: string | string[]) => {
      deletes.push(ids)
    },
  }
  return { service: service as never, updates, deletes }
}

test("settings compensation restores the exact previous row", async () => {
  const { service, updates, deletes } = createService()

  await restorePostalSettings(service, { existing })

  const { created_at: _c, updated_at: _u, deleted_at: _d, ...restored } = existing
  assert.deepEqual(updates, [restored])
  assert.deepEqual(deletes, [])
})

test("settings compensation removes a row created by the workflow", async () => {
  const { service, updates, deletes } = createService()

  await restorePostalSettings(service, { existing: null })

  assert.deepEqual(updates, [])
  assert.deepEqual(deletes, [POSTAL_SETTINGS_ID])
})
