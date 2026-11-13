import test from "node:test"
import assert from "node:assert/strict"
import { asValue } from "@medusajs/framework/awilix"
import { createMedusaContainer, Modules } from "@medusajs/framework/utils"
import { recordPostalWebhookWorkflow } from "./record-postal-webhook"
import { publishPostalWebhookWorkflow } from "./publish-postal-webhook"
import { preparePostalWebhook } from "../modules/postal/webhooks"

const sentCallback = {
  event_type: "message.sent",
  status: "sent",
  message: {
    id: 28638,
    tag: "uhlhosting.medusa-notification-postal:postal-test",
  },
}

const makeContainer = ({ failEmit = false } = {}) => {
  const rows = new Map<string, Record<string, unknown>>()
  const emitted: string[] = []
  const service = {
    getPluginOptions: async () => ({
      notification_retention_days: { days: null, invalid: false },
      webhook_event_retention_days: { days: null, invalid: false },
      ignore_engagement_webhooks: false,
    }),
    createPostalWebhookEvents: async (data: Record<string, unknown>) => {
      const row = { id: `pstlwh_${rows.size + 1}`, ...data, published_at: null }
      rows.set(row.id, row)
      return row
    },
    listPostalWebhookEvents: async () => [],
    retrievePostalWebhookEvent: async (id: string) => rows.get(id),
    claimWebhookPublication: async (id: string) =>
      rows.get(id)?.published_at ? null : "owner",
    settleWebhookPublication: async (id: string, _owner: string, success: boolean) => {
      if (success) rows.get(id)!.published_at = new Date()
      return true
    },
  }
  const container = createMedusaContainer()
  container.register({
    postalPlugin: asValue(service),
    [Modules.EVENT_BUS]: asValue({
      emit: async (message: { name: string }) => {
        if (failEmit) throw new Error("bus down")
        emitted.push(message.name)
      },
      // The workflow engine releases or clears grouped events after a run.
      releaseGroupedEvents: async () => {},
      clearGroupedEvents: async () => {},
    }),
  })

  return { container, rows, emitted }
}

test("recordPostalWebhookWorkflow surfaces missing persistence", async () => {
  await assert.rejects(
    recordPostalWebhookWorkflow(createMedusaContainer()).run({
      input: preparePostalWebhook(sentCallback),
    }),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      error.message === "Postal module is not registered"
  )
})

test("recordPostalWebhookWorkflow records the callback, then publishes it", async () => {
  const { container, rows, emitted } = makeContainer()

  const { result } = await recordPostalWebhookWorkflow(container).run({
    input: preparePostalWebhook(sentCallback),
  })

  assert.equal(result?.id, "pstlwh_1")
  assert.equal(rows.size, 1)
  assert.deepEqual(emitted, ["postal.sent"])
  assert.ok(rows.get("pstlwh_1")?.published_at)
})

test("recordPostalWebhookWorkflow does not publish an ignored callback", async () => {
  const { container, rows, emitted } = makeContainer()

  const { result } = await recordPostalWebhookWorkflow(container).run({
    input: preparePostalWebhook({ ...sentCallback, message: { id: 1 } }),
  })

  assert.equal(result, null)
  assert.equal(rows.size, 0)
  assert.equal(emitted.length, 0)
})

test("a failed publication keeps the durable receipt for the minute job", async () => {
  const failing = makeContainer({ failEmit: true })

  await assert.rejects(
    recordPostalWebhookWorkflow(failing.container).run({
      input: preparePostalWebhook(sentCallback),
    })
  )
  assert.equal(failing.rows.size, 1)
  assert.equal(failing.rows.get("pstlwh_1")?.published_at, null)
})

test("publishPostalWebhookWorkflow emits a pending receipt exactly once", async () => {
  const { container, rows, emitted } = makeContainer()
  await service(container).createPostalWebhookEvents({
    event_type: "message.sent",
    status: "sent",
    message_id: "28638",
    occurred_at: null,
  })

  const first = await publishPostalWebhookWorkflow(container).run({
    input: { id: "pstlwh_1" },
  })
  const second = await publishPostalWebhookWorkflow(container).run({
    input: { id: "pstlwh_1" },
  })

  assert.deepEqual(first.result, { id: "pstlwh_1", published: true })
  assert.deepEqual(second.result, { id: "pstlwh_1", published: false })
  assert.deepEqual(emitted, ["postal.sent"])
  assert.ok(rows.get("pstlwh_1")?.published_at)
})

function service(container: ReturnType<typeof createMedusaContainer>) {
  return container.resolve("postalPlugin") as {
    createPostalWebhookEvents: (data: Record<string, unknown>) => Promise<unknown>
  }
}
