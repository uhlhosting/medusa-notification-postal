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
import { WorkflowManager } from "@medusajs/framework/orchestration"
import { sendPostalTestWorkflow } from "./send-postal-test"
import { recordPostalWebhookWorkflow } from "./record-postal-webhook"
import * as publicWorkflows from "./index"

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
  // No per-message sender: the provider uses the configured one.
  assert.equal(row.from, undefined)
  assert.equal(row.channel, "email")
  assert.equal(row.template, "order-placed")
  assert.equal(row.trigger_type, "postal.admin.test_send")
  assert.equal(row.idempotency_key, "postal:test:postaltest_1:order-placed:ops@example.com")
  assert.equal(row.data, undefined)
  assert.equal(row.content?.subject, "Order confirmation")
  assert.match(row.content?.html || "", /Thanks for your order/)
  // Only the Postal extras travel in provider_data (invariant 2).
  // Unset extras do not survive the step boundary.
  assert.deepEqual(row.provider_data, { headers: {}, custom_args: {} })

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

test("a test to several recipients sends one notification each", async () => {
  const { container, stored } = makeContainer()

  const { result } = await sendPostalTestWorkflow(container as never).run({
    input: {
      run_id: "postaltest_many",
      to: ["a@example.com", "b@example.com"],
      template: "welcome",
    },
  })

  assert.deepEqual(
    stored.map((row) => row.idempotency_key),
    [
      "postal:test:postaltest_many:welcome:a@example.com",
      "postal:test:postaltest_many:welcome:b@example.com",
    ]
  )
  assert.equal(result.notifications.length, 2)
  assert.equal(result.deduplicated, false)
  assert.deepEqual(result.delivery.to, ["a@example.com", "b@example.com"])
})

test("only the test send and the webhook recording are stored, for seven days", () => {
  const SEVEN_DAYS = 604800
  const optionsOf = (workflow: { getName(): string }) =>
    WorkflowManager.getWorkflow(workflow.getName())?.options

  for (const workflow of [sendPostalTestWorkflow, recordPostalWebhookWorkflow]) {
    const options = optionsOf(workflow)
    assert.equal(options?.store, true, workflow.getName())
    assert.equal(options?.retentionTime, SEVEN_DAYS, workflow.getName())
  }
  // A replayed callback must run again to re-attempt publication
  // (invariant 15), so the webhook workflow is never idempotent.
  assert.notEqual(optionsOf(recordPostalWebhookWorkflow)?.idempotent, true)
  assert.notEqual(optionsOf(sendPostalTestWorkflow)?.idempotent, true)

  const others = [
    publicWorkflows.savePostalSettingsWorkflow,
    publicWorkflows.publishPostalWebhookWorkflow,
    publicWorkflows.postalPurgeExpiredNotificationsWorkflow,
    publicWorkflows.postalPurgeWebhookEventsWorkflow,
  ]
  for (const workflow of others) {
    assert.notEqual(optionsOf(workflow)?.store, true, workflow.getName())
    assert.equal(optionsOf(workflow)?.retentionTime, undefined, workflow.getName())
  }
})

test("the plugin exposes no send workflow", () => {
  assert.equal("sendPostalEmailWorkflow" in publicWorkflows, false)
  assert.equal(WorkflowManager.getWorkflow("send-postal-email"), undefined)
})
