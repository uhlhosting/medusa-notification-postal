import test from "node:test"
import assert from "node:assert/strict"
import Module from "node:module"
import { postalWebhookSchema } from "./[token]/validators"
import { toPostalWebhookResponse } from "./[token]/helpers"

const workflowRuns: Array<{ scope: unknown; input: Record<string, any> }> = []
let workflowResult: unknown = null
const originalRequire = Module.prototype.require

Module.prototype.require = function (id: string) {
  if (id.includes("workflows/record-postal-webhook")) {
    return {
      recordPostalWebhookWorkflow: (scope: unknown) => ({
        run: async ({ input }: { input: Record<string, any> }) => {
          workflowRuns.push({ scope, input })
          return { result: workflowResult }
        },
      }),
    }
  }
  return Reflect.apply(originalRequire, this, arguments)
}

let POST: typeof import("./[token]/route").POST
try {
  POST = require("./[token]/route").POST
} finally {
  Module.prototype.require = originalRequire
}

const invoke = async (validatedBody: Record<string, unknown>) => {
  const scope = { resolve: () => null }
  const output: Record<string, unknown> = {}
  const response = {
    status(code: number) {
      output.status = code
      return response
    },
    json(body: Record<string, unknown>) {
      output.body = body
      return body
    },
  }

  await POST(
    {
      scope,
      validatedBody,
      body: { unvalidated: true },
      params: { token: "authentication-is-tested-in-middleware" },
    } as never,
    response as never
  )

  return { scope, output }
}

test("tokenized Postal webhook route records only redacted metadata from the validated body", async () => {
  workflowRuns.length = 0
  workflowResult = { id: "pstlwh_1", event_type: "message.sent", status: "sent", message_id: "123", occurred_at: null }

  const { scope, output } = await invoke({
    event: "MessageSent",
    payload: {
      status: "Sent",
      message: {
        id: 123,
        to: "private@example.test",
        subject: "private subject",
        tag: "uhlhosting.medusa-notification-postal:postal-test",
      },
    },
  })

  assert.equal(workflowRuns.length, 1)
  assert.equal(workflowRuns[0]?.scope, scope)
  assert.equal(workflowRuns[0]?.input.event.event_type, "message.sent")
  assert.equal(workflowRuns[0]?.input.event.message_id, "123")
  assert.equal(workflowRuns[0]?.input.from_plugin, true)
  assert.equal(JSON.stringify(workflowRuns[0]?.input).includes("private"), false)
  assert.equal(JSON.stringify(workflowRuns[0]?.input).includes("unvalidated"), false)
  assert.equal(output.status, 202)
  assert.deepEqual(output.body, {
    event: { id: "pstlwh_1", event_type: "message.sent", status: "sent" },
  })
})

test("tokenized Postal webhook route acknowledges ignored callbacks", async () => {
  workflowResult = null
  const { output } = await invoke({ event: "MessageSent", payload: {} })

  assert.equal(output.status, 202)
  assert.deepEqual(output.body, { ignored: true })
})

test("webhook response never carries callback content", () => {
  assert.deepEqual(
    toPostalWebhookResponse({
      id: "pstlwh_2",
      event_type: "message.bounced",
      status: "bounced",
      message_id: "9",
      occurred_at: new Date("2026-11-13T10:00:00.000Z"),
      duplicate: true,
    }),
    { event: { id: "pstlwh_2", event_type: "message.bounced", status: "bounced" } }
  )
})

test("webhook body schema checks the Postal envelope and keeps bare events", () => {
  const envelope = {
    event: "MessageSent",
    uuid: "5c4a1c2e-0000-4000-8000-000000000000",
    timestamp: 1763028000.123,
    payload: { status: "Sent", message: { id: 1 } },
  }
  assert.deepEqual(postalWebhookSchema.parse(envelope), envelope)
  assert.deepEqual(
    postalWebhookSchema.parse({ status: "Sent", message: { id: 1 } }),
    { status: "Sent", message: { id: 1 } }
  )
  for (const body of [
    { event: 42 },
    { event: "" },
    { event: "x".repeat(65) },
    { event: "MessageSent", payload: [] },
    { event: "MessageSent", payload: "text" },
    { timestamp: "yesterday" },
    { uuid: 7 },
    [],
    "MessageSent",
  ]) {
    assert.equal(postalWebhookSchema.safeParse(body).success, false, JSON.stringify(body))
  }
})
