import test from "node:test"
import assert from "node:assert/strict"
import { recordPostalWebhookEventStepHandler } from "./record-postal-webhook"
import { preparePostalWebhook } from "../../modules/postal/webhooks"

const engagementPayload = {
  event: "message.link_clicked",
  status: "clicked",
  message: {
    id: "msg_click_wf",
    recipient: "r@example.com",
    tag: "uhlhosting.medusa-notification-postal:order-placed",
  },
}

const makeWebhookContainer = (ignoreEngagement: boolean) => {
  const created: unknown[] = []
  const service = {
    createPostalWebhookEvents: async (data: Record<string, unknown>) => {
      created.push(data)
      return { id: "pstlwh_1", ...data }
    },
    listPostalWebhookEvents: async () => [],
    getPluginOptions: async () => ({
      notification_retention_days: { days: null, invalid: false },
      webhook_event_retention_days: { days: null, invalid: false },
      ignore_engagement_webhooks: ignoreEngagement,
    }),
  }
  const container = {
    resolve: (key: string) => (key === "postalPlugin" ? service : null),
  }

  return { container, created }
}

test("recordPostalWebhookEventStep does not store engagement callbacks when ignore_engagement_webhooks is on", async () => {
  const { container, created } = makeWebhookContainer(true)

  const { output: result } = await recordPostalWebhookEventStepHandler(
    preparePostalWebhook(engagementPayload),
    { container }
  )

  assert.equal(result, null)
  assert.equal(created.length, 0)
})

test("recordPostalWebhookEventStep records engagement callbacks when the option is off", async () => {
  const { container, created } = makeWebhookContainer(false)

  const { output: result } = await recordPostalWebhookEventStepHandler(
    preparePostalWebhook(engagementPayload),
    { container }
  )

  assert.equal(result?.status, "clicked")
  // The published id is the one the data model generated for the row.
  assert.equal(result?.id, "pstlwh_1")
  assert.equal(created.length, 1)
})

test("recordPostalWebhookEventStep drops engagement callbacks that claim a delivery status", async () => {
  const { container, created } = makeWebhookContainer(true)

  const { output: result } = await recordPostalWebhookEventStepHandler(
    preparePostalWebhook({ ...engagementPayload, status: "Sent" }),
    { container }
  )

  assert.equal(result, null)
  assert.equal(created.length, 0)
})
