import test, { beforeEach } from "node:test"
import assert from "node:assert/strict"
import { asValue } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  createMedusaContainer,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import type { CreateNotificationDTO } from "@medusajs/framework/types"
import { sendPostalTestWorkflow } from "./send-postal-test"
import { sendPostalEmailWorkflow } from "./send-postal-email"

const ENV_KEYS = ["POSTAL_FROM", "POSTAL_BASE_URL", "POSTAL_API_KEY", "POSTAL_TEST_TO"]

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key]
  process.env.POSTAL_API_KEY = "isolated-api-key"
})

type StoredNotification = CreateNotificationDTO & {
  id: string
  status: "success"
  external_id: string
  created_at: Date
}

/**
 * A container with Query and a Notification module that deduplicates by
 * idempotency key the way @medusajs/notification does.
 */
const makeContainer = (
  settingRow: Record<string, unknown> | null = {
    id: "postal",
    from_address: "no-reply@example.com",
    base_url: "https://postal.example.com",
    test_to: "ops@example.com",
  }
) => {
  const stored: StoredNotification[] = []
  const queries: unknown[] = []
  const notification = {
    createNotifications: async (data: CreateNotificationDTO[]) => {
      const created: StoredNotification[] = []
      for (const entry of data) {
        if (
          entry.idempotency_key &&
          stored.some((row) => row.idempotency_key === entry.idempotency_key)
        ) {
          continue
        }
        const row: StoredNotification = {
          ...entry,
          id: `noti_${stored.length + 1}`,
          status: "success",
          external_id: `${1000 + stored.length}`,
          created_at: new Date("2026-11-13T10:00:00.000Z"),
        }
        stored.push(row)
        created.push(row)
      }
      return created
    },
  }
  const query = {
    graph: async (config: unknown) => {
      queries.push(config)
      return { data: settingRow ? [settingRow] : [] }
    },
  }
  const container = createMedusaContainer()
  container.register({
    [ContainerRegistrationKeys.QUERY]: asValue(query),
    [Modules.NOTIFICATION]: asValue(notification),
  })

  return { container, stored, queries }
}

test("a test send reads settings through Query and sends one complete notification", async () => {
  const { container, stored, queries } = makeContainer()

  const { result } = await sendPostalTestWorkflow(container as never).run({
    input: { run_id: "postaltest_1", template: "order-placed" },
    context: { transactionId: "postaltest_1" },
  })

  assert.deepEqual(queries, [
    {
      entity: "postal_setting",
      fields: ["id", "from_address", "base_url", "test_to"],
      filters: { id: "postal" },
    },
  ])
  assert.equal(stored.length, 1)
  const [row] = stored
  assert.equal(row.to, "ops@example.com")
  assert.equal(row.from, "no-reply@example.com")
  assert.equal(row.template, "order-placed")
  assert.equal(row.trigger_type, "postal.admin.test_send")
  assert.equal(row.idempotency_key, "postal:postaltest_1:order-placed:ops@example.com")
  assert.equal(row.data, undefined)
  assert.equal(row.content?.subject, "Order confirmation")
  assert.equal((row.provider_data as Record<string, unknown>).workflow_run_id, "postaltest_1")

  assert.deepEqual(result.delivery, {
    id: "noti_1",
    to: ["ops@example.com"],
    subject: "Order confirmation",
    delivered_at: "2026-11-13T10:00:00.000Z",
  })
  assert.deepEqual(result.notifications, [
    {
      id: "noti_1",
      to: "ops@example.com",
      status: "success",
      external_id: "1000",
      created_at: "2026-11-13T10:00:00.000Z",
    },
  ])
  assert.equal(result.deduplicated, false)
  // Only the public settings DTO leaves the workflow (invariant 3).
  assert.equal(result.settings.api_key, "")
  assert.equal(result.settings.webhook_token, "")
  assert.equal(result.settings.configured.api_key, true)
})

test("a second run with the same run id is deduplicated, not re-sent", async () => {
  const { container, stored } = makeContainer()
  const run = () =>
    sendPostalTestWorkflow(container as never).run({
      input: { run_id: "postaltest_dup", to: "a@example.com" },
    })

  await run()
  const { result } = await run()

  assert.equal(stored.length, 1)
  assert.equal(result.deduplicated, true)
  assert.deepEqual(result.notifications, [])
  assert.equal(result.delivery.id, null)
  assert.equal(result.delivery.delivered_at, null)
})

test("an unknown template is INVALID_DATA and nothing is sent", async () => {
  const { container, stored } = makeContainer()

  await assert.rejects(
    sendPostalTestWorkflow(container as never).run({
      input: { run_id: "postaltest_2", template: "nope" as never },
    }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.INVALID_DATA &&
      error.message === "Unknown Postal template: nope"
  )
  assert.equal(stored.length, 0)
})

test("incomplete settings are INVALID_DATA and nothing is sent", async () => {
  const { container, stored } = makeContainer(null)

  await assert.rejects(
    sendPostalTestWorkflow(container as never).run({
      input: { run_id: "postaltest_3", to: "a@example.com" },
    }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.INVALID_DATA &&
      error.message === "POSTAL_FROM is required"
  )
  assert.equal(stored.length, 0)
})

test("sendPostalEmailWorkflow keys a send without a run id by its transaction id", async () => {
  const { container, stored } = makeContainer()
  const input = {
    to: ["a@example.com", "b@example.com"],
    template: "receipt",
    resource_type: "order",
    resource_id: "order_1",
    provider_data: { subject: "Receipt", text: "Thanks" },
  }

  const first = await sendPostalEmailWorkflow(container as never).run({
    input,
    context: { transactionId: "tx_receipt" },
  })
  const replay = await sendPostalEmailWorkflow(container as never).run({
    input,
    context: { transactionId: "tx_receipt" },
  })

  assert.equal(stored.length, 2)
  assert.deepEqual(
    stored.map((row) => row.idempotency_key),
    [
      "postal:tx_receipt:receipt:a@example.com",
      "postal:tx_receipt:receipt:b@example.com",
    ]
  )
  assert.equal(stored[0].resource_type, "order")
  assert.equal(stored[0].resource_id, "order_1")
  assert.equal(first.result.notifications.length, 2)
  assert.equal(first.result.deduplicated, false)
  assert.equal(replay.result.deduplicated, true)
})
