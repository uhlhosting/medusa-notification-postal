import test from "node:test"
import assert from "node:assert/strict"

// Mock the workflow using require cache manipulation
const mockWorkflow = {
  runCount: 0,
  lastInput: null as any,
  lastContext: null as any,
  returnDelivery: null as any
}

// Intercept module loading
import Module from "node:module"
const originalRequire = Module.prototype.require
Module.prototype.require = function (id: string) {
  if (id.includes("workflows/send-postal-test")) {
    return {
      sendPostalTestWorkflow: () => ({
        run: async (args: any) => {
          mockWorkflow.runCount++
          mockWorkflow.lastInput = args.input
          mockWorkflow.lastContext = args.context
          return {
            result: {
              delivery: mockWorkflow.returnDelivery,
            }
          }
        }
      })
    }
  }
  return originalRequire.apply(this, arguments as any)
}

// Now import the route which will use the mocked module
let POST: any;
try {
  POST = require("./route").POST
} finally {
  // Restore original require
  Module.prototype.require = originalRequire
}

const createResponse = () => {
  const output: { status: number; payload?: Record<string, unknown> } = { status: 200 }
  const response = {
    status(status: number) {
      output.status = status
      return response
    },
    json(payload: Record<string, unknown>) {
      output.payload = payload
      return payload
    },
  }

  return { output, response }
}

test("send test route runs the workflow under a unique transaction id and returns the delivery", async () => {
  mockWorkflow.runCount = 0
  mockWorkflow.lastInput = null
  mockWorkflow.returnDelivery = {
    id: "noti_1",
    to: ["test@example.com"],
    subject: "Test Subject",
    delivered_at: "2026-11-13T10:00:00.000Z",
  }

  const req = {
    scope: {},
    validatedBody: {
      to: "test@example.com",
      from_name: "Test From",
      reply_to: "reply@example.com",
      template: "order-placed",
      subject: "Test Subject",
      html: "<p>html</p>",
      text: "text",
      cc: "cc@example.com",
      bcc: "bcc@example.com",
      headers: { "X-Test": "test" },
      custom_args: { "arg": "value" },
      metadata: { "meta": "data" }
    }
  } as any

  const { output, response } = createResponse()

  await POST(req, response as any)

  assert.equal(mockWorkflow.runCount, 1)
  assert.equal(output.status, 200)
  assert.deepEqual(Object.keys(output.payload ?? {}).sort(), ["delivery", "to", "workflow_run_id"])
  const runId = output.payload?.workflow_run_id as string
  assert.match(runId, /^postaltest_[0-9A-Z]{26}$/)
  // The trace id is the Medusa transaction id of the run.
  assert.deepEqual(mockWorkflow.lastContext, { transactionId: runId })
  assert.equal(output.payload?.to, "test@example.com")
  assert.deepEqual(output.payload?.delivery, mockWorkflow.returnDelivery)

  assert.deepEqual(mockWorkflow.lastInput, {
    to: "test@example.com",
    from_name: "Test From",
    reply_to: "reply@example.com",
    template: "order-placed",
    subject: "Test Subject",
    html: "<p>html</p>",
    text: "text",
    cc: "cc@example.com",
    bcc: "bcc@example.com",
    headers: { "X-Test": "test" },
    custom_args: { "arg": "value" },
    metadata: { "meta": "data" },
    run_id: output.payload?.workflow_run_id
  })
})

test("send test route uses fallback values for optional fields", async () => {
  mockWorkflow.runCount = 0
  mockWorkflow.lastInput = null
  mockWorkflow.returnDelivery = {
    id: "noti_2",
    to: ["test2@example.com"],
    subject: "Test Subject 2",
    delivered_at: "2026-11-13T10:00:00.000Z",
  }

  const req = {
    scope: {},
    validatedBody: {
      to: "test2@example.com",
      subject: "Test Subject 2",
    }
  } as any

  const { output, response } = createResponse()

  await POST(req, response as any)

  assert.equal(mockWorkflow.runCount, 1)
  assert.equal(output.status, 200)

  assert.ok(mockWorkflow.lastInput)
  assert.equal(mockWorkflow.lastInput.to, "test2@example.com")
  assert.equal(mockWorkflow.lastInput.subject, "Test Subject 2")
})

test("send test route echoes the resolved recipients when the caller sent none", async () => {
  mockWorkflow.returnDelivery = {
    id: "noti_3",
    to: ["ops@example.com"],
    subject: "Postal test from Medusa Admin",
    delivered_at: "2026-11-13T10:00:00.000Z",
  }

  const { output, response } = createResponse()

  await POST({ scope: {}, validatedBody: {} } as any, response as any)

  assert.deepEqual(output.payload?.to, ["ops@example.com"])
})

test("send test route never reuses a run id, so rapid tests are not deduplicated", async () => {
  mockWorkflow.returnDelivery = {
    id: "noti_4",
    to: ["ops@example.com"],
    subject: "Postal test from Medusa Admin",
    delivered_at: "2026-11-13T10:00:00.000Z",
  }
  const ids = new Set<string>()

  for (let index = 0; index < 20; index++) {
    const { output, response } = createResponse()
    await POST({ scope: {}, validatedBody: { to: "ops@example.com" } } as any, response as any)
    ids.add(output.payload?.workflow_run_id as string)
  }

  assert.equal(ids.size, 20)
})
